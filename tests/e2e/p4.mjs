import { editorControl } from './editor-controls.mjs'
import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'

await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const state = JSON.parse(readFileSync('artifacts/p4-state.json', 'utf8').replace(/^\uFEFF/, ''))
const results = []
mkdirSync('artifacts/p4', { recursive: true })
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const originals = Object.fromEntries(['hwp', 'hwpx'].map(f => [f, hash(readFileSync(`test_samples/public/p0-basic.${f}`))]))
const row = (page, name) => page.locator(`tr[data-cy-files-list-row-name="${name}"]`)
async function menu(page, name) {
  await row(page, name).locator('button[aria-haspopup="menu"]').click()
  await expect(page.getByRole('menu').last()).toBeVisible()
}
async function launch(page, context, name) {
  console.log(`OPEN ${name}`)
  await menu(page, name)
  const popup = context.waitForEvent('page')
  await page.getByRole('menuitem', { name: 'RHWP를 새 창에서 열기', exact: true }).click()
  const editor = await popup
  try { await expect((await editorControl(editor, '#copy'))).toBeEnabled({ timeout: 120_000 }) }
  catch (error) {
    console.error('편집기 열기 실패', editor.url(), await editor.locator('body').innerText())
    await editor.screenshot({path:'artifacts/p4/open-failure.png'})
    throw error
  }
  assert.equal(await editor.evaluate(() => window.opener), null)
  return editor
}
async function edit(page, marker) {
  const frame = page.frameLocator('#rhwp-editor iframe')
  await frame.getByRole('textbox', { name: '문서 편집 입력', exact: true }).focus()
  await page.keyboard.press('Control+Home')
  await page.keyboard.type(marker)
}
async function cancelReload(page) {
  const origin = await page.evaluate(() => performance.timeOrigin)
  const dialog = page.waitForEvent('dialog')
  await page.evaluate(() => setTimeout(() => location.reload(), 0))
  const warning = await dialog
  assert.equal(warning.type(), 'beforeunload')
  await warning.dismiss()
  assert.equal(await page.evaluate(() => performance.timeOrigin), origin)
}
async function cancelClose(page) {
  const dialog = page.waitForEvent('dialog')
  await page.close({ runBeforeUnload: true })
  const warning = await dialog
  assert.equal(warning.type(), 'beforeunload')
  await warning.dismiss()
  assert.equal(page.isClosed(), false)
  await expect((await editorControl(page, '#save'))).toBeEnabled()
}
try {
  for (const base of ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']) {
    const install = base.includes('subdir') ? 'subdir' : 'root'
    const ids = state[install]
    for (const [browserName, engine] of Object.entries({ chromium, firefox })) {
      const browser = await engine.launch()
      const contexts = []
      try {
        const external = [], csp = [], errors = [], failedAssets = []
        async function login(user) {
          const context = await browser.newContext({ ignoreHTTPSErrors: true })
          contexts.push(context)
          await context.addInitScript(() => document.addEventListener('securitypolicyviolation', event => {
            console.error(`P4_CSP:${event.violatedDirective}:${event.blockedURI}`)
          }))
          context.on('page', page => {
            page.on('pageerror', error => errors.push(error.message))
            page.on('console', msg => { if (msg.text().startsWith('P4_CSP:')) csp.push(msg.text()) })
          })
          context.on('request', request => { if (new URL(request.url()).origin !== new URL(base).origin) external.push(request.url()) })
          context.on('response', response => {
            if (response.url().includes('/apps/nc-rhwp-editor/js/') && response.status() >= 400) failedAssets.push(response.url())
          })
          const page = await context.newPage()
          await page.goto(`${base}/login`)
          await page.locator('[name=user]').fill(user)
          await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
          await page.locator('button[type=submit]').click()
          await page.waitForURL(url => !url.pathname.includes('/login'))
          await page.goto(`${base}/index.php/apps/files/files?dir=${user === 'p0-a' ? '/rhwp-p2' : '/'}`)
          await row(page, user === 'p0-a' ? 'owner.hwp' : 'read.hwp').waitFor()
          console.log(`LOGIN ${browserName} ${install} ${user}`)
          return { context, page }
        }
        const a = await login('p0-a')
        await menu(a.page, 'wrong.txt')
        await expect(a.page.getByRole('menuitem', { name: 'RHWP를 새 창에서 열기', exact: true })).toHaveCount(0)
        await a.page.keyboard.press('Escape')
        // 경계값은 실제 등록된 액션의 조건을 관찰한다. UI 정상 노출은 아래 별도로 검증한다.
        assert.deepEqual(await a.page.evaluate(() => {
          const action = window._nc_files_scope.v4_0.fileActions.get('rhwp-open')
          const node = { type: 'file', basename: 'UPPER.HWPX', permissions: 1, id: '42' }
          return [action.enabled({nodes:[node]}), action.enabled({nodes:[]}), action.enabled({nodes:[node,node]}),
            action.enabled({nodes:[{...node, permissions:0}]}), action.enabled({nodes:[{...node,type:'folder'}]}),
            action.enabled({nodes:[{...node,id:'9007199254740993'}]})]
        }), [true, false, false, false, false, false])
        const b = await login('p0-b')
        const readOnly = await launch(b.page, b.context, 'read.hwp')
        await expect(readOnly.locator('#document-mode')).toHaveText('열람 전용')
        await expect((await editorControl(readOnly, '#save'))).toBeDisabled()
        await readOnly.screenshot({ path: `artifacts/p4/${browserName}-${install}-readonly.png` })
        await readOnly.close()
        // 쓰기 공유의 UI는 서버 canUpdate를 따른다.
        const shared = await launch(b.page, b.context, 'update.hwpx')
        await expect(shared.locator('#document-mode')).toHaveText('편집')
        await expect((await editorControl(shared, '#save'))).toBeEnabled()
        await shared.close()
        for (const [name, format] of [['owner.hwp', 'hwp'], ['update.hwpx', 'hwpx']]) {
          const cell = row(a.page, name).locator('[data-cy-files-list-row-mtime] .nc-datetime')
          const beforeTime = await cell.getAttribute('title')
          const filesOrigin = await a.page.evaluate(() => performance.timeOrigin)
          const editor = await launch(a.page, a.context, name)
          assert.ok(editor.url().includes(`/apps/nc-rhwp-editor/editor/${ids[name]}`))
          await expect(editor.locator('#document-mode')).toHaveText('편집')
          const marker = `P4_${browserName}_${install}_${format}_`
          await edit(editor, marker)
          await editor.keyboard.press('Escape')
          await expect((await editorControl(editor, '#save'))).toBeEnabled()
          await cancelReload(editor)
          await cancelClose(editor)
          const refreshed = a.page.waitForResponse(response => response.request().method() === 'PROPFIND' && response.url().includes(name) && response.status() === 207)
          await (await editorControl(editor, '#save')).click()
          await expect((await editorControl(editor, '#save-status'))).toHaveText('Nextcloud에 저장했습니다.', { timeout: 120_000 })
          const davResponse = await refreshed
          assert.ok((await davResponse.text()).includes('getlastmodified'))
          await expect(cell).not.toHaveAttribute('title', beforeTime)
          assert.equal(await a.page.evaluate(() => performance.timeOrigin), filesOrigin, '목록 전체 reload 없이 행 갱신')
          const token = await editor.locator('head').getAttribute('data-requesttoken')
          const saved = await a.context.request.get(`${base}/index.php/apps/nc-rhwp-editor/api/files/${ids[name]}/content`, { headers: {requesttoken:token} })
          assert.equal(saved.status(),200)
          const doc = new HwpDocument(await saved.body())
          try { assert.ok(doc.getTextFileUnicode().includes(marker)) } finally { doc.free() }
          // 알림 유실/미지원 시 포커스 복귀 경로도 서버 조회를 수행한다.
          const focusRefresh = a.page.waitForResponse(response => response.request().method() === 'PROPFIND' && response.url().includes(name))
          await a.page.evaluate(() => window.dispatchEvent(new Event('focus')))
          await focusRefresh
          await editor.screenshot({ path: `artifacts/p4/${browserName}-${install}-${format}.png` })
          await editor.close()
          results.push({ base, browser: browserName, format, scenario: 'Files 열기·편집·저장·행 갱신', passed: true })
          console.log(`PASS ${browserName} ${install} ${format}`)
        }
        // 깨진 문서는 접근 가능한 오류 상태와 새 창 복구 링크를 제공한다.
        await menu(a.page, 'invalid.hwp')
        const invalidPromise = a.context.waitForEvent('page')
        await a.page.getByRole('menuitem', {name:'RHWP를 새 창에서 열기',exact:true}).click()
        const invalid = await invalidPromise
        await expect((await editorControl(invalid, '#save-status'))).toContainText('열기 실패')
        await expect((await editorControl(invalid, '#save-status'))).toHaveAttribute('role','alert')
        assert.equal(await invalid.evaluate(() => document.activeElement.id),'save-status')
        await expect((await editorControl(invalid, '#save'))).toBeDisabled()
        await expect((await editorControl(invalid, '#files-link'))).toHaveAttribute('target','_blank')
        await invalid.screenshot({path:`artifacts/p4/${browserName}-${install}-error.png`})
        await invalid.close()
        await a.page.screenshot({path:`artifacts/p4/${browserName}-${install}-files.png`})
        assert.deepEqual(external,[])
        assert.deepEqual(csp,[])
        assert.deepEqual(errors,[])
        assert.deepEqual(failedAssets,[])
        results.push({base,browser:browserName,scenario:'형식·권한·경계값·오류·네트워크/CSP',passed:true})
      } finally { for (const context of contexts) await context.close(); await browser.close() }
    }
  }
  for (const format of ['hwp','hwpx']) assert.equal(hash(readFileSync(`test_samples/public/p0-basic.${format}`)), originals[format])
} finally { writeFileSync('artifacts/p4/results.json',JSON.stringify(results,null,2)) }
