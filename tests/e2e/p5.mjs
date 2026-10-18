import { editorControl } from './editor-controls.mjs'
import { chromium, firefox } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const state = JSON.parse(readFileSync('artifacts/p5-state.json', 'utf8').replace(/^\uFEFF/, ''))
const results = []
mkdirSync('artifacts/p5', { recursive: true })
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const originals = Object.fromEntries(['hwp', 'hwpx'].map(f => [f, hash(readFileSync(`test_samples/public/p0-basic.${f}`))]))
function text(bytes) { const d = new HwpDocument(bytes); try { return d.getTextFileUnicode() } finally { d.free() } }
for (const base of ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']) {
  const ids = state[base.includes('subdir') ? 'subdir' : 'root']
  for (const [name, engine] of Object.entries({ chromium, firefox })) {
    const browser = await engine.launch()
    const context = await browser.newContext({ ignoreHTTPSErrors: true, acceptDownloads: true })
    try {
      const errors = [], external = [], csp = []
      await context.addInitScript(() => document.addEventListener('securitypolicyviolation', event => console.error('P5_CSP:' + event.violatedDirective)))
      context.on('request', request => { if (new URL(request.url()).origin !== new URL(base).origin) external.push(request.url()) })
      context.on('page', page => {
        page.on('pageerror', error => errors.push(error.message))
        page.on('console', msg => { if (msg.text().startsWith('P5_CSP:')) csp.push(msg.text()) })
        page.on('dialog', dialog => dialog.accept())
      })
      const page = await context.newPage()
      await page.goto(`${base}/login`)
      await page.locator('[name="user"]').fill('p0-a')
      await page.locator('[name="password"]').fill(process.env.P0_USER_PASSWORD)
      await page.locator('button[type="submit"]').click()
      await page.waitForURL(url => !url.pathname.includes('/login'))
      const token = await page.locator('head').getAttribute('data-requesttoken')
      const url = file => `${base}/index.php/apps/nc-rhwp-editor/editor/${ids[file]}`
      const api = file => `${base}/index.php/apps/nc-rhwp-editor/api/files/${ids[file]}/content`
      const get = async file => { const response = await context.request.get(api(file), { headers: { requesttoken: token } }); assert.equal(response.status(), 200); return response.body() }
      async function open(target, file) {
        await target.goto(url(file))
        await (await editorControl(target, '#copy:enabled')).waitFor({ timeout: 120_000 })
        return target.frames().find(f => f.url().includes('/studio?'))
      }
      async function edit(target, frame, marker) {
        await frame.getByRole('textbox', { name: '문서 편집 입력', exact: true }).focus()
        await target.keyboard.press('Control+Home')
        await target.keyboard.type(marker)
        await (await editorControl(target, '#save-status')).filter({ hasText: '편집 내용이 변경' }).waitFor()
      }
      async function dirty(frame) { return frame.evaluate(() => window.rhwpStudio.nextcloudSafety.isDirty()) }
      for (const format of ['hwp', 'hwpx']) {
        const file = `equation.${format}`, frame = await open(page, file)
        await edit(page, frame, `P5_SHORTCUT_${name}_${format}_`)
        assert.equal(await dirty(frame), true)
        await page.keyboard.press('Control+s')
        await page.getByText('Nextcloud에 저장했습니다.', { exact: true }).waitFor({ timeout: 60_000 })
        assert.equal(await dirty(frame), false)
        assert.ok(text(await get(file)).includes(`P5_SHORTCUT_${name}_${format}_`))
        // 호스트 포커스에서도 같은 저장 함수로 연결된다.
        await edit(page, frame, 'HOST_SHORTCUT_')
        await (await editorControl(page, '#save-status')).focus()
        await page.keyboard.press('Control+s')
        await page.getByText('Nextcloud에 저장했습니다.', { exact: true }).waitFor()
        assert.equal(await dirty(frame), false)
        console.log(`PASS: ${name} ${base} ${format} iframe/host Ctrl+S 및 dirty`)
      }
      // 두 사용자 세션의 실제 편집 창이 같은 revision에서 시작한다.
      const rivalContext = await browser.newContext({ ignoreHTTPSErrors: true })
      const rival = await rivalContext.newPage()
      await rival.goto(`${base}/login`)
      await rival.locator('[name="user"]').fill('p0-b')
      await rival.locator('[name="password"]').fill(process.env.P0_USER_PASSWORD)
      await rival.locator('button[type="submit"]').click()
      await rival.waitForURL(url => !url.pathname.includes('/login'))
      const frame = await open(page, 'equation.hwpx'), other = await open(rival, 'equation.hwpx')
      await edit(page, frame, 'WINNER_')
      await edit(rival, other, 'LOSER_')
      await (await editorControl(page, '#save')).click()
      await page.getByText('Nextcloud에 저장했습니다.', { exact: true }).waitFor()
      const winner = hash(await get('equation.hwpx'))
      await (await editorControl(rival, '#save')).click()
      await (await editorControl(rival, '#save-status')).filter({ hasText: '충돌' }).waitFor()
      assert.equal(hash(await get('equation.hwpx')), winner)
      assert.equal(await dirty(other), true)
      await rivalContext.close()
      // 실제 HTTP 중단/507 응답에서 원본과 엔진 dirty 유지, 연결 복구 후 재시도.
      for (const failure of ['aborted', 'quota']) {
        await edit(page, frame, `P5_${failure}_`)
        const before = hash(await get('equation.hwpx'))
        const pattern = `**/apps/nc-rhwp-editor/api/files/${ids['equation.hwpx']}/content`
        await page.route(pattern, route => route.request().method() !== 'PUT' ? route.continue()
          : failure === 'aborted' ? route.abort('connectionreset') : route.fulfill({ status: 507, contentType: 'application/json', body: '{"code":"quota_exceeded"}' }))
        await (await editorControl(page, '#save')).click()
        await (await editorControl(page, '#save-status')).filter({ hasText: '편집 내용을 유지' }).waitFor()
        assert.equal(hash(await get('equation.hwpx')), before)
        assert.equal(await dirty(frame), true)
        await page.unroute(pattern)
        await (await editorControl(page, '#save')).click()
        await page.getByText('Nextcloud에 저장했습니다.', { exact: true }).waitFor()
        assert.equal(await dirty(frame), false)
      }
      // 서버 commit 뒤 응답만 유실: 결과 불명 상태를 성공으로 처리하지 않는다.
      await edit(page, frame, 'P5_COMMITTED_RESPONSE_LOST_')
      const responseLostPattern = `**/apps/nc-rhwp-editor/api/files/${ids['equation.hwpx']}/content`
      await page.route(responseLostPattern, async route => {
        if (route.request().method() !== 'PUT') return route.continue()
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        await route.abort('connectionreset')
      })
      await (await editorControl(page, '#save')).click()
      await (await editorControl(page, '#save-status')).filter({ hasText: '편집 내용을 유지' }).waitFor()
      assert.equal(await dirty(frame), true)
      assert.ok(text(await get('equation.hwpx')).includes('P5_COMMITTED_RESPONSE_LOST_'))
      const committed = hash(await get('equation.hwpx'))
      await page.unroute(responseLostPattern)
      await (await editorControl(page, '#save')).click()
      await (await editorControl(page, '#save-status')).filter({ hasText: '충돌' }).waitFor()
      assert.equal(hash(await get('equation.hwpx')), committed)
      assert.equal(await dirty(frame), true)
      // 보고서 전달 오류/실제 손실 보고 주입: PUT 자체가 없어야 한다.
      for (const fault of ['loss', 'missing']) {
        const f = await open(page, 'equation.hwp')
        await edit(page, f, 'P5_BLOCKED_')
        const before = hash(await get('equation.hwp'))
        await f.evaluate(fault => {
          const bridge = window.rhwpStudio.nextcloudSafety, original = bridge.export
          bridge.export = format => {
            const artifact = original(format)
            if (fault === 'missing') delete artifact.contentLoss
            else { artifact.contentLoss.count = 1; artifact.contentLoss.losses = [{ code: 'controlOmitted', subject: 'control', path: 'test', reason: 'unsupportedByOutputFormat' }] }
            return artifact
          }
        }, fault)
        let puts = 0
        const listener = request => { if (request.method() === 'PUT') puts++ }
        page.on('request', listener)
        await (await editorControl(page, '#save')).click()
        await (await editorControl(page, '#save-status')).filter({ hasText: '원본 저장을 차단' }).waitFor()
        assert.equal(puts, 0)
        assert.equal(hash(await get('equation.hwp')), before)
        assert.equal(await dirty(f), true)
        page.off('request', listener)
        const download = page.waitForEvent('download')
        await (await editorControl(page, '#copy')).click()
        await (await download).saveAs(`artifacts/p5/${name}-${base.includes('subdir') ? 'subdir' : 'root'}-${fault}.hwp`)
        assert.equal(await dirty(f), true)
      }
      const protectedFrame = await open(page, 'metadata.hwpx')
      assert.equal(await (await editorControl(page, '#save')).isDisabled(), true)
      assert.ok(await protectedFrame.locator('body').count())
      await page.screenshot({ path: `artifacts/p5/${name}-${base.includes('subdir') ? 'subdir' : 'root'}.png` })
      assert.deepEqual(errors, []); assert.deepEqual(csp, []); assert.deepEqual(external, [])
      results.push({ base, browser: name, shortcuts: true, dirty: true, twoUsersTwoTabsConflict: true, abortAndQuotaRetry: true, committedResponseLostAndStaleRetry: true, lossReportBlockedBeforePut: true, protectedMetadata: true, errors, csp, external })
      console.log(`PASS: P5 ${name} ${base} 충돌/중단/507/손실 차단/사본/보호 속성`)
    } finally { await context.close(); await browser.close() }
  }
}
for (const format of ['hwp', 'hwpx']) assert.equal(hash(readFileSync(`test_samples/public/p0-basic.${format}`)), originals[format])
writeFileSync('artifacts/p5/e2e.json', JSON.stringify(results, null, 2) + '\n')
