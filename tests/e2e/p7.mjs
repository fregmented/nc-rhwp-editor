import { beginEvidence } from '../../tools/test-evidence.mjs'
const finishEvidence = beginEvidence(`artifacts/p7/results${process.env.P7_COMPAT ? '-compat' : ''}.json`)
import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const matrix = process.env.P7_COMPAT ? [
  ['33', 'https://nextcloud33', JSON.parse(readFileSync('artifacts/p7-33-state.json', 'utf8'))],
  ['34', 'https://nextcloud34/nextcloud', JSON.parse(readFileSync('artifacts/p7-34-state.json', 'utf8'))],
] : Object.entries(JSON.parse(readFileSync('artifacts/p4-state.json', 'utf8').replace(/^\uFEFF/, '')))
  .map(([scope, ids]) => [`35-${scope}`, scope === 'root' ? 'https://nextcloud' : 'https://nextcloud-subdir/nextcloud', ids])
const results = []
mkdirSync('artifacts/p7', { recursive: true })
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
for (const [version, base, ids] of matrix) for (const [browserName, engine] of Object.entries({ chromium, firefox })) {
  const browser = await engine.launch()
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  const errors = [], external = [], csp = []
  context.on('request', req => { if (new URL(req.url()).origin !== new URL(base).origin) external.push(req.url()) })
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.error(`P7_CSP:${e.violatedDirective}:${e.blockedURI}`)))
  context.on('page', p => {
    p.on('pageerror', error => errors.push(error.message))
    p.on('console', msg => { if (msg.text().startsWith('P7_CSP:')) csp.push(msg.text()) })
  })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.text().startsWith('P7_CSP:')) csp.push(msg.text()) })
  try {
    console.log('START', version, browserName)
    await page.goto(`${base}/login`)
    await page.locator('[name=user]').fill('p0-a')
    await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('[type=submit]').click()
    await page.waitForURL(url => !url.pathname.includes('/login'))
    const setupToken = await page.locator('head').getAttribute('data-requesttoken')
    assert.ok((await context.request.put(`${base}/remote.php/dav/files/p0-a/rhwp-p2/owner.hwp`, {
      headers: { requesttoken: setupToken }, data: readFileSync('test_samples/public/p0-basic.hwp'),
    })).ok())
    await page.goto(`${base}/index.php/apps/files/files?dir=/rhwp-p2`)
    const row = page.locator('tr[data-cy-files-list-row-name="owner.hwp"]')
    await row.waitFor()
    // 파일명 클릭으로 실제 Files 기본 액션을 실행한다.
    await row.getByText('owner', { exact: true }).click()
    console.log('CLICK', version, browserName)
    const dialog = page.getByRole('dialog', { name: 'owner.hwp — RHWP 편집기', exact: true })
    await expect(dialog).toBeVisible()
    const host = page.frameLocator('#rhwp-modal > iframe')
    const studio = host.frameLocator('#rhwp-editor iframe')
    await expect(studio.locator('#save')).toBeEnabled({ timeout: 120000 })
    console.log('MOUNT', version, browserName)
    const editorFrame = page.frames().find(frame => /\/editor\/\d+/.test(frame.url()))
    const token = await host.locator('head').getAttribute('data-requesttoken')
    const api = `${base}/index.php/apps/nc-rhwp-editor/api/files/`
    const anonymous = await browser.newContext({ ignoreHTTPSErrors: true })
    try {
      const denied = await anonymous.request.get(`${api}${ids['owner.hwp']}/content`, { maxRedirects: 0 })
      assert.ok([401, 403, 303].includes(denied.status()), `미인증 차단 ${denied.status()}`)
    } finally { await anonymous.close() }
    for (const csrf of [undefined, 'invalid']) {
      const denied = await context.request.put(`${api}${ids['owner.hwp']}/content`, {
        headers: { 'Content-Type': 'application/octet-stream', ...(csrf ? { requesttoken: csrf } : {}) },
        data: readFileSync('test_samples/public/p0-basic.hwp'),
      })
      assert.equal(denied.status(), 412)
      assert.equal((await denied.json()).message, 'CSRF check failed')
    }
    const stale = await context.request.put(`${api}${ids['owner.hwp']}/content`, {
      headers: { requesttoken: token, 'Content-Type': 'application/octet-stream', 'If-Match': '"stale"' },
      data: readFileSync('test_samples/public/p0-basic.hwp'),
    })
    assert.equal(stale.status(), 412)
    const before = await context.request.get(`${api}${ids['owner.hwp']}/content`, { headers: { requesttoken: token } })
    assert.equal(before.headers()['cache-control'], 'no-store')
    assert.equal(before.headers()['x-content-type-options'], 'nosniff')
    const originalHash = hash(await before.body())
    await studio.getByRole('textbox', { name: '문서 편집 입력', exact: true }).focus()
    await page.keyboard.press('Control+Home')
    const marker = `P7_${version}_${browserName}_`
    await page.keyboard.type(marker)
    // 위조된 종료 승인 메시지는 거절한다.
    await page.evaluate(() => window.postMessage({ type: 'rhwp:close-approved' }, location.origin))
    await expect(dialog).toBeVisible()
    page.once('dialog', d => d.dismiss())
    await dialog.getByRole('button', { name: '편집기 닫기', exact: true }).click()
    await expect(dialog).toBeVisible()
    await studio.locator('[data-menu=file] > .menu-title').click()
    console.log('CLOSE-CANCELLED', version, browserName)
    await studio.locator('#draft-enabled').check()
    // 실제 30초 타이머와 IndexedDB commit을 기다린다.
    await expect(studio.locator('#draft-list option')).toHaveCount(1, { timeout: 45000 })
    await expect(studio.locator('#draft-status')).toContainText('복구 초안을 보관')
    const draftId = await studio.locator('#draft-list').inputValue()
    console.log('DRAFT', version, browserName)
    assert.ok(draftId)
    // 다른 파일의 초안과 만료된 초안은 현재 파일 복구 목록에 섞이지 않는다.
    await editorFrame.evaluate(async ({ draftId, otherId }) => {
      const db = await new Promise((resolve, reject) => { const req = indexedDB.open('nc-rhwp-drafts-v1', 1); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error) })
      await new Promise((resolve, reject) => {
        const tx = db.transaction('drafts', 'readwrite'), store = tx.objectStore('drafts'), req = store.get(draftId)
        req.onsuccess = () => {
          store.put({ ...req.result, id: 'other-file', fileId: otherId })
          store.put({ ...req.result, id: 'other-user', scope: req.result.scope.replace(/p0-a$/, 'p0-b') })
          store.put({ ...req.result, id: 'expired', updated: Date.now() - 8 * 86400000 })
        }
        tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error)
      })
      db.close()
    }, { draftId, otherId: ids['move.hwp'] })
    // 재열기에서 같은 사용자·파일의 초안만 복구 후보로 표시한다.
    const acceptReload = d => { console.log('RELOAD-DIALOG', d.type()); void d.accept() }
    page.on('dialog', acceptReload)
    await editorFrame.goto(editorFrame.url())
    await expect(studio.locator('#save')).toBeEnabled({ timeout: 120000 })
    page.off('dialog', acceptReload)
    console.log('RELOADED', version, browserName)
    await studio.locator('[data-menu=file] > .menu-title').click()
    await expect(studio.locator('#draft-list option')).toHaveCount(1)
    await expect(studio.locator('#draft-enabled')).not.toBeChecked()
    await studio.locator('#draft-restore').click()
    await expect(studio.locator('#save-status')).toContainText('초안을 복구')
    await expect(studio.locator('#autosave')).not.toBeChecked()
    await studio.locator('#save').click()
    await expect(studio.locator('#save-status')).toHaveText('Nextcloud에 저장했습니다.', { timeout: 120000 })
    await studio.locator('[data-menu=file] > .menu-title').click()
    await expect(studio.locator('#draft-list option')).toHaveCount(0)
    const saved = await context.request.get(`${api}${ids['owner.hwp']}/content`, { headers: { requesttoken: token } })
    assert.notEqual(hash(await saved.body()), originalHash)
    // 새 형식의 사본 저장과 안전성 거절 모두 원본 보존을 검사한다.
    await studio.locator('#show-save-as').click()
    await expect(studio.locator('#save-as')).toBeEnabled()
    const convertedName = `p7-${version}-${browserName}-${Date.now()}.hwpx`
    await studio.locator('#save-as-format').selectOption('hwpx')
    await studio.locator('#save-as-name').fill(convertedName)
    await studio.locator('#save-as').click()
    await expect(studio.locator('#save-status')).toContainText(/이후 저장은 이 파일|차단/, { timeout: 120000 })
    const converted = !(await studio.locator('#save-as-dialog').isVisible())
    assert.equal(converted, true, '기본 HWP→HWPX는 실제 서버 저장까지 통과해야 한다')
    if (converted) {
      assert.ok(editorFrame.url().match(/\/editor\/(\d+)/)[1] !== String(ids['owner.hwp']))
      const newId = editorFrame.url().match(/\/editor\/(\d+)/)[1]
      const meta = await context.request.get(`${api}${newId}/meta`, { headers: { requesttoken: token } })
      assert.equal((await meta.json()).format, 'hwpx')
    } else await studio.locator('#cancel-save-as').click()
    const unchanged = await context.request.get(`${api}${ids['owner.hwp']}/content`, { headers: { requesttoken: token } })
    assert.equal(hash(await unchanged.body()), hash(await saved.body()))
    await page.screenshot({ path: `artifacts/p7/${version}-${browserName}.png` })
    page.once('dialog', d => d.accept())
    await dialog.getByRole('button', { name: '편집기 닫기', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    assert.equal(await row.evaluate(el => el.contains(document.activeElement)), true, '닫은 뒤 Files 행에 포커스 복원')
    // 반대 방향의 안전한 변환은 실제 브라우저에서도 새 ID로 저장한다.
    assert.ok((await context.request.put(`${base}/remote.php/dav/files/p0-a/rhwp-p2/update.hwpx`, {
      headers: { requesttoken: token }, data: readFileSync('test_samples/public/p0-basic.hwpx'),
    })).ok())
    await page.locator('tr[data-cy-files-list-row-name="update.hwpx"]').getByText('update', { exact: true }).click()
    const convertedHost = page.frameLocator('#rhwp-modal > iframe')
    const convertedStudio = convertedHost.frameLocator('#rhwp-editor iframe')
    await expect(convertedStudio.locator('#save')).toBeEnabled({ timeout: 120000 })
    await convertedStudio.locator('[data-menu=file] > .menu-title').click()
    await expect(convertedStudio.locator('#draft-list option')).toHaveCount(0)
    await convertedStudio.locator('#show-save-as').click()
    await expect(convertedStudio.locator('#save-as')).toBeEnabled()
    await convertedStudio.locator('#save-as-format').selectOption('hwp')
    await convertedStudio.locator('#save-as-name').fill(`p7-reverse-${version}-${browserName}-${Date.now()}.hwp`)
    await convertedStudio.locator('#save-as').click()
    await expect(convertedStudio.locator('#save-status')).toContainText('이후 저장은 이 파일', { timeout: 120000 })
    assert.notEqual(page.frames().find(frame => /\/editor\/\d+/.test(frame.url())).url().match(/\/editor\/(\d+)/)[1], String(ids['update.hwpx']))
    await page.getByRole('button', { name: '편집기 닫기', exact: true }).click()
    await expect(page.locator('#rhwp-modal')).toHaveCount(0)
    assert.deepEqual(errors, [])
    assert.deepEqual(csp, [])
    assert.deepEqual(external, [])
    results.push({ version, browser: browserName, result: 'PASS', hwpToHwpx: converted, hwpxToHwp: true, checks: '기본 클릭·모달·종료 취소·포커스 복원·메시지 검증·파일/사용자별 초안·만료·재열기·복구·저장 후 삭제·형식 변경·원본 보존·외부 요청 0' })
    console.log('PASS', version, browserName, { converted })
  } catch (error) {
    await page.screenshot({ path: `artifacts/p7/${version}-${browserName}-failure.png` }).catch(() => {})
    console.error('STATE', await page.locator('body').innerText(), errors)
    throw error
  } finally {
    await browser.close()
    writeFileSync(`artifacts/p7/results${process.env.P7_COMPAT ? '-compat' : ''}.json`, JSON.stringify(results, null, 2))
  }
}

finishEvidence()
