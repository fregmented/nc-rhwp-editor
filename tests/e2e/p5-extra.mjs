import { editorControl } from './editor-controls.mjs'
import { chromium, firefox } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const state = JSON.parse(readFileSync('artifacts/p5-state.json', 'utf8').replace(/^\uFEFF/, ''))
const results = []
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
function text(bytes) { const d = new HwpDocument(bytes); try { return d.getTextFileUnicode() } finally { d.free() } }
for (const base of ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']) {
  const ids = state[base.includes('subdir') ? 'subdir' : 'root']
  for (const [name, engine] of Object.entries({ chromium, firefox })) {
    const browser = await engine.launch(), context = await browser.newContext({ ignoreHTTPSErrors: true })
    try {
      const page = await context.newPage(), errors = [], external = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('dialog', dialog => dialog.accept())
      context.on('request', request => { if (new URL(request.url()).origin !== new URL(base).origin) external.push(request.url()) })
      await page.clock.install()
      await page.goto(`${base}/login`)
      await page.locator('[name="user"]').fill('p0-a')
      await page.locator('[name="password"]').fill(process.env.P0_USER_PASSWORD)
      await page.locator('button[type="submit"]').click()
      await page.waitForURL(url => !url.pathname.includes('/login'))
      const token = await page.locator('head').getAttribute('data-requesttoken')
      const api = id => `${base}/index.php/apps/nc-rhwp-editor/api/files/${id}/content`
      async function get(id) { const response = await context.request.get(api(id), { headers: { requesttoken: token } }); assert.equal(response.status(), 200); return response.body() }
      async function edit(frame, marker) {
        await frame.getByRole('textbox', { name: '문서 편집 입력', exact: true }).focus()
        await page.keyboard.press('Control+Home'); await page.keyboard.type(marker)
      }
      for (const format of ['hwp', 'hwpx']) {
        const originalId = ids[`equation.${format}`], original = hash(await get(originalId))
        const copyApi = `${base}/index.php/apps/nc-rhwp-editor/api/files/${originalId}/copy`
        const body = await get(originalId)
        const conditions = { requesttoken: token, 'Content-Type': 'application/octet-stream', 'If-None-Match': '*' }
        const denied = await context.request.put(`${copyApi}?name=csrf-${Date.now()}.${format}`, { headers: { 'Content-Type': 'application/octet-stream', 'If-None-Match': '*' }, data: body })
        assert.equal(denied.status(), 412, '사본 API도 CSRF 필수')
        const noCondition = await context.request.put(`${copyApi}?name=condition-${Date.now()}.${format}`, { headers: { requesttoken: token, 'Content-Type': 'application/octet-stream' }, data: body })
        assert.equal(noCondition.status(), 428)
        const raceName = `api-race-${Date.now()}-${Math.random().toString(16).slice(2)}.${format}`
        const racers = await Promise.all([1, 2].map(() => context.request.put(copyApi, { params: { name: raceName }, headers: conditions, data: body })))
        assert.equal(racers.filter(r => r.status() === 201).length, 1)
        assert.ok(racers.every(r => [201, 409, 423].includes(r.status())))
        await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${originalId}`)
        await (await editorControl(page, '#show-save-as:enabled')).waitFor({ timeout: 120_000 })
        const frame = page.frames().find(f => f.url().includes('/studio?'))
        const marker = `P5_COPY_${name}_${format}_`
        await edit(frame, marker)
        const target = `사본-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.${format}`
        await (await editorControl(page, '#save-as-name')).fill(target)
        await (await editorControl(page, '#save-as')).click()
        await (await editorControl(page, '#save-status')).filter({ hasText: '이후 저장은 이 파일' }).waitFor({ timeout: 60_000 })
        const createdId = Number(new URL(page.url()).pathname.split('/').at(-1))
        assert.notEqual(createdId, originalId)
        assert.ok(text(await get(createdId)).includes(marker))
        assert.equal(hash(await get(originalId)), original)
        assert.equal(await frame.evaluate(() => window.rhwpStudio.nextcloudSafety.isDirty()), false)
        // 같은 이름은 확인 전까지 덮어쓰지 않는다.
        await edit(frame, 'COLLISION_')
        const beforeCollision = hash(await get(createdId))
        await (await editorControl(page, '#save-as-name')).fill(target)
        await (await editorControl(page, '#save-as')).click()
        await frame.locator('#overwrite-confirm').waitFor()
        assert.equal(hash(await get(createdId)), beforeCollision)
        assert.equal(await frame.evaluate(() => window.rhwpStudio.nextcloudSafety.isDirty()), true)
        await frame.locator('#overwrite-cancel').click()
        await frame.locator('#cancel-save-as').click()
        // 자동 저장은 실제 30초 interval을 가상 시간으로 실행한다.
        await (await editorControl(page, '#autosave')).check()
        await frame.getByRole('textbox', { name: '문서 편집 입력', exact: true }).focus()
        await page.clock.fastForward(31_000)
        await (await editorControl(page, '#save-status')).filter({ hasText: /^Nextcloud에 저장했습니다\.$/ }).waitFor({ timeout: 60_000 })
        assert.ok(text(await get(createdId)).includes('COLLISION_'))
        assert.equal(hash(await get(originalId)), original)
        assert.equal(await frame.evaluate(() => window.rhwpStudio.nextcloudSafety.isDirty()), false)
        assert.equal(await page.evaluate(() => document.activeElement.tagName), 'IFRAME', '자동 저장 후 편집 포커스 복원')
        await edit(frame, 'AUTO_FAILURE_')
        const beforeFailure = hash(await get(createdId))
        let puts = 0
        const pattern = `**/apps/nc-rhwp-editor/api/files/${createdId}/content`
        await page.route(pattern, route => {
          if (route.request().method() !== 'PUT') return route.continue()
          puts++
          return route.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"internal_error"}' })
        })
        await page.clock.fastForward(31_000)
        await (await editorControl(page, '#save-status')).filter({ hasText: '자동 저장을 중지' }).waitFor()
        assert.equal(await (await editorControl(page, '#autosave')).isChecked(), false)
        assert.equal(hash(await get(createdId)), beforeFailure)
        assert.equal(await frame.evaluate(() => window.rhwpStudio.nextcloudSafety.isDirty()), true)
        await page.clock.fastForward(61_000)
        assert.equal(puts, 1, '실패 후 자동 반복 저장 없음')
        await page.unroute(pattern)
        await (await editorControl(page, '#save')).click()
        await (await editorControl(page, '#save-status')).filter({ hasText: /^Nextcloud에 저장했습니다\.$/ }).waitFor()
        assert.ok(text(await get(createdId)).includes('AUTO_FAILURE_'))
        await page.reload()
        await (await editorControl(page, '#show-save-as:enabled')).waitFor({ timeout: 120_000 })
        assert.equal(await page.locator('#document-name').textContent(), target)
        results.push({ base, browser: name, format, saveAsRetarget: true, originalPreserved: true, collisionBlocked: true, autosave: true, failureStopsAutosave: true, reload: true })
        console.log(`PASS: ${name} ${base} ${format} 사본/대상 전환/충돌/자동저장/실패 중지/재열기`)
      }
      // 읽기 공유 문서는 자신의 생성 가능한 폴더에 별도 사본을 만들 수 있다.
      const readId = ids['read.hwp']
      const readHash = hash(await get(readId))
      const roContext = await browser.newContext({ ignoreHTTPSErrors: true })
      try {
        const ro = await roContext.newPage()
        await ro.goto(`${base}/login`)
        await ro.locator('[name="user"]').fill('p0-b'); await ro.locator('[name="password"]').fill(process.env.P0_USER_PASSWORD)
        await ro.locator('button[type="submit"]').click(); await ro.waitForURL(url => !url.pathname.includes('/login'))
        await ro.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${readId}`)
        await (await editorControl(ro, '#show-save-as:enabled')).waitFor({ timeout: 120_000 })
        assert.equal(await (await editorControl(ro, '#save')).isDisabled(), true)
        await (await editorControl(ro, '#save-as-name')).fill(`읽기전용-사본-${Date.now()}-${Math.random().toString(16).slice(2)}.hwp`)
        await (await editorControl(ro, '#save-as')).click()
        await (await editorControl(ro, '#save-status')).filter({ hasText: '이후 저장은 이 파일' }).waitFor()
        assert.equal(await (await editorControl(ro, '#save')).isEnabled(), true)
        assert.equal(hash(await get(readId)), readHash)
      } finally { await roContext.close() }
      assert.deepEqual(errors, []); assert.deepEqual(external, [])
      await page.screenshot({ path: `artifacts/p5/extra-${name}-${base.includes('subdir') ? 'subdir' : 'root'}.png` })
    } finally { await context.close(); await browser.close() }
  }
}
writeFileSync('artifacts/p5/extra.json', JSON.stringify(results, null, 2) + '\n')
