import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const base = process.env.EDITOR_TEST_BASE || 'https://nextcloud'
const scope = new URL(base).pathname.startsWith('/nextcloud') ? 'subdir' : 'root'
const out = `artifacts/save-browser/${scope}`
mkdirSync(out, { recursive: true })
const results = []
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
for (const [name, engine] of Object.entries({ chromium, firefox })) {
  const browser = await engine.launch()
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('dialog', dialog => dialog.accept())
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', async response => {
    if (response.url().includes('/api/folders')) {
      const data = await response.json().catch(() => ({}))
      console.log(name, 'folder response', response.status(), JSON.stringify({ code: data.code, canCreate: data.canCreate, count: data.entries?.length }))
    }
  })
  let directory, headers
  try {
    await page.goto(`${base}/login`)
    await page.locator('[name=user]').fill('p0-a')
    await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('[type=submit]').click()
    await page.waitForURL(url => !url.pathname.includes('login'))
    headers = { requesttoken: await page.locator('head').getAttribute('data-requesttoken') }
    const directoryName = `save-browser-${name}-${Date.now()}`
    directory = `${base}/remote.php/dav/files/p0-a/${directoryName}`
    const dav = (...parts) => `${directory}/${parts.map(encodeURIComponent).join('/')}`
    const mkcol = async url => assert.equal((await context.request.fetch(url, { method: 'MKCOL', headers })).status(), 201)
    await mkcol(directory)
    await mkcol(dav('대상'))
    await mkcol(dav('대상', '하위'))
    const original = readFileSync('test_samples/public/p0-basic.hwp')
    for (const url of [dav('source.hwp'), dav('대상', 'existing.hwp')]) assert.equal((await context.request.put(url, { headers, data: original })).status(), 201)
    const propfind = await context.request.fetch(dav('source.hwp'), { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
    const sourceId = (await propfind.text()).match(/<oc:fileid>(\d+)<\/oc:fileid>/)[1]
    await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${sourceId}`)
    const frame = page.frameLocator('#rhwp-editor iframe')
    await expect(frame.locator('#show-save-as')).toBeEnabled({ timeout: 120000 })
    await expect(frame.locator(':modal')).toHaveCount(0)
    const input = frame.getByRole('textbox', { name: '문서 편집 입력', exact: true })
    await input.focus()
    await page.keyboard.press('Control+Home')
    await page.keyboard.type(`BROWSER_${name}_`)
    let writes = 0
    page.on('request', request => { if (request.method() === 'PUT' && request.url().includes('/api/files/')) writes++ })
    const open = async () => {
      await frame.locator('[data-menu=file] > .menu-title').click()
      await frame.locator('#show-save-as').click()
      await expect(frame.locator('#save-as-dialog')).toBeVisible()
      try { await expect(frame.locator('#save-as')).toBeEnabled() }
      catch (error) { console.error(await frame.locator('#folder-status').textContent(), errors); throw error }
    }
    const folder = name => frame.locator('#folder-entries button[data-type=folder]').filter({ hasText: name })
    await open()
    await page.keyboard.press('Control+s')
    assert.equal(writes, 0, '모달에서 Ctrl+S가 원본을 저장하지 않음')
    await frame.locator('#folder-search').fill('대상')
    await frame.locator('#folder-search-form button').click()
    await expect(folder('대상')).toHaveCount(1)
    await folder('대상').click()
    await expect(frame.locator('#folder-path')).toHaveText(`/${directoryName}/대상`)
    await frame.locator('#folder-entries button').filter({ hasText: 'existing.hwp' }).click()
    await frame.locator('#save-as').click()
    await expect(frame.locator('#overwrite-confirm')).toBeVisible()
    await expect(frame.locator('#overwrite-question')).toContainText('existing.hwp')
    assert.equal(writes, 0, '명시적 확인 전 업로드 없음')
    await page.screenshot({ path: `${out}/${name}-confirm.png` })
    await frame.locator('#overwrite-cancel').click()
    assert.equal(hash(await (await context.request.get(dav('대상', 'existing.hwp'), { headers })).body()), hash(original), '덮어쓰기 취소 시 기존 파일 보존')
    await frame.locator('#save-as').click()
    await expect(frame.locator('#overwrite-confirm')).toBeVisible()
    const external = Buffer.concat([original, Buffer.from('external-change')])
    await context.request.put(dav('대상', 'existing.hwp'), { headers, data: external })
    await frame.locator('#overwrite-accept').click()
    await expect(frame.locator('#save-as-error')).toContainText('충돌', { timeout: 30000 })
    await expect(frame.locator('#save-as-dialog')).toBeVisible()
    assert.equal(hash(await (await context.request.get(dav('대상', 'existing.hwp'), { headers })).body()), hash(external), '확인 후 변경 충돌에서 대상 보존')
    await context.request.put(dav('대상', 'existing.hwp'), { headers, data: original })
    await frame.locator('#save-as').click()
    await expect(frame.locator('#overwrite-confirm')).toBeVisible()
    await frame.locator('#overwrite-accept').click()
    await expect(frame.locator('#save-as-dialog')).not.toBeVisible({ timeout: 30000 })
    await expect(frame.locator('#save-status')).toContainText('기존 파일 existing.hwp에 저장했습니다.')
    assert.notEqual(hash(await (await context.request.get(dav('대상', 'existing.hwp'), { headers })).body()), hash(original), '확인 후 편집 내용으로 대상 갱신')
    assert.equal(hash(await (await context.request.get(dav('source.hwp'), { headers })).body()), hash(original), '원본 파일 보존')
    assert.notEqual(new URL(page.url()).pathname.split('/').at(-1), sourceId, '이후 저장 대상 전환')
    await open()
    await folder('하위').click()
    await expect(frame.locator('#folder-path')).toHaveText(`/${directoryName}/대상/하위`)
    await frame.locator('#folder-up').click()
    await expect(frame.locator('#folder-path')).toHaveText(`/${directoryName}/대상`)
    await folder('하위').click()
    await expect(frame.locator('#folder-path')).toHaveText(`/${directoryName}/대상/하위`)
    await frame.locator('#save-as-name').fill('new-copy.hwp')
    await page.screenshot({ path: `${out}/${name}-browser.png` })
    await frame.locator('#save-as').click()
    await expect(frame.locator('#save-as-dialog')).not.toBeVisible({ timeout: 30000 })
    assert.equal((await context.request.get(dav('대상', '하위', 'new-copy.hwp'), { headers })).status(), 200)
    await open()
    await frame.locator('#folder-home').click()
    await expect(frame.locator('#folder-path')).toHaveText('/')
    const folders = '**/apps/nc-rhwp-editor/api/folders*'
    await page.route(folders, route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"code":"unavailable"}' }))
    await frame.locator('#folder-refresh').click()
    await expect(frame.locator('#folder-status')).toContainText('불러오지 못했습니다')
    await expect(frame.locator('#save-as')).toBeDisabled()
    await page.unroute(folders)
    await frame.locator('#folder-refresh').click()
    await expect(frame.locator('#save-as')).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(frame.locator(':modal')).toHaveCount(0)
    assert.deepEqual(errors, [])
    results.push({ base, browser: name, result: 'PASS', checks: '저장 시에만 모달, 폴더 검색·상위·내 파일, 폴더 선택 저장, 덮어쓰기 취소·승인·버전 충돌, 원본 보존, 대상 전환, 목록 실패·복구, Escape' })
  } finally {
    if (directory) await context.request.delete(directory, { headers })
    await browser.close()
    writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2))
  }
}
console.log(JSON.stringify(results, null, 2))
