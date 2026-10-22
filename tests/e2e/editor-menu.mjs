import { beginEvidence } from '../../tools/test-evidence.mjs'
import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fixtureHeaders } from './fixture-session.mjs'
const results = []
const base = process.env.EDITOR_TEST_BASE || 'https://nextcloud'
const scope = new URL(base).pathname.startsWith('/nextcloud') ? 'subdir' : 'root'
const output = `artifacts/editor-menu/${scope}`
const finishEvidence = beginEvidence(`${output}/results.json`)
mkdirSync(output, { recursive: true })
for (const [name, engine] of Object.entries({ chromium, firefox })) {
  const browser = await engine.launch()
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } })
  if (process.env.P7_NO_UUID) await context.addInitScript(() => {
    // 보안 컨텍스트 밖에서 randomUUID가 없는 경우에도 편집기 진입을 보장한다.
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', dialog => dialog.accept())
  let dav, headers
  try {
    await page.goto(`${base}/login?redirect_url=${encodeURIComponent(`${new URL(base).pathname.replace(/\/$/, '')}/index.php/apps/nc-rhwp-editor/print`)}`)
    await page.locator('[name=user]').fill('p0-a')
    await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('[type=submit]').click()
    await page.waitForURL(url => !url.pathname.includes('login'), { waitUntil: 'load', timeout: 60000 })
    headers = await fixtureHeaders(context, base)
    const filename = `menu-${name}.hwp`
    dav = `${base}/remote.php/dav/files/p0-a/${filename}`
    assert.ok((await context.request.put(dav, { headers, data: readFileSync('test_samples/public/p0-basic.hwp') })).ok())
    const props = await context.request.fetch(dav, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
    const id = (await props.text()).match(/<oc:fileid>(\d+)<\/oc:fileid>/)[1]
    await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${id}`)
    // 파일 내용으로 캐시 키를 구분해 이전 빌드의 JS/CSS가 섞이지 않는지 확인한다.
    for (const [selector, attribute, path] of [
      ['script[src*="/js/editor.js"]', 'src', 'js/editor.js'],
      ['link[href*="/css/editor.css"]', 'href', 'css/editor.css'],
      ['#rhwp-host', 'data-menu-style', 'css/editor-menu.css'],
    ]) {
      const asset = new URL(await page.locator(selector).getAttribute(attribute), page.url())
      assert.equal(asset.searchParams.get('v'), createHash('sha256').update(readFileSync(path)).digest('hex'))
    }
    const frame = page.frameLocator('#rhwp-editor iframe')
    await expect(frame.locator('#copy')).toBeEnabled({ timeout: 120000 })
    assert.equal(await page.locator('#rhwp-controls').count(), 0)
    const bounds = await page.locator('#rhwp-editor iframe').boundingBox()
    assert.equal(bounds.y, 0)
    assert.equal(bounds.height, 900)
    const menu = async () => {
      if (!await frame.locator('#save').isVisible()) await frame.locator('[data-menu=file] > .menu-title').click()
    }
    await menu()
    await expect(frame.locator('#save')).toBeVisible()
    await page.screenshot({ path: `${output}/${name}-menu.png` })
    console.log(name, 'help'); await frame.locator('#show-save-help').click()
    await expect(frame.locator('#save-help-panel')).toBeVisible()
    await frame.locator('#show-save-help').click()
    await menu()
    console.log(name, 'save-as browser'); await frame.locator('#show-save-as').click()
    await expect(frame.locator('#save-as-name')).toBeFocused()
    await expect(frame.locator('#save-as-dialog')).toBeVisible()
    await expect(frame.locator(':modal')).toHaveCount(1)
    await expect(frame.locator('#save-as')).toBeEnabled()
    await frame.locator('#cancel-save-as').click()
    await menu()
    console.log(name, 'autosave'); await frame.locator('#autosave').check()
    await expect(frame.locator('#save-status')).toContainText('자동 저장을 켰습니다')
    await frame.locator('#autosave').uncheck()
    console.log(name, 'download'); await frame.locator('#copy').click()
    await expect(frame.locator('#save-status')).toContainText('다운로드를 요청했습니다')
    const input = frame.getByRole('textbox', { name: '문서 편집 입력', exact: true })
    await input.focus()
    await page.keyboard.press('Control+Home')
    await page.keyboard.type(`MENU_${name}_`)
    await menu()
    console.log(name, 'save'); await frame.locator('#save').click()
    await expect(frame.locator('#save-status')).toHaveText('Nextcloud에 저장했습니다.', { timeout: 30000 })
    await input.focus()
    await page.keyboard.type('SHORTCUT_')
    await page.keyboard.press('Control+s')
    await expect(frame.locator('#save-status')).toHaveText('Nextcloud에 저장했습니다.', { timeout: 30000 })
    if (name === 'chromium' && scope === 'root') {
      console.log(name, 'automatic save and focus')
      await menu()
      await frame.locator('#autosave').check()
      await input.focus()
      await page.keyboard.type('AUTO_')
      await expect(frame.locator('#save-status')).toHaveText('Nextcloud에 저장했습니다.', { timeout: 45000 })
      await expect(input).toBeFocused()
      await menu()
      await frame.locator('#autosave').uncheck()
    }
    const pattern = '**/apps/nc-rhwp-editor/api/files/*/content'
    await page.route(pattern, route => route.request().method() === 'PUT' ? route.fulfill({ status: 412, contentType: 'application/json', body: JSON.stringify({ code: 'revision_conflict' }) }) : route.continue())
    await menu()
    console.log(name, 'save'); await frame.locator('#save').click()
    await expect(frame.locator('#save-status')).toHaveAttribute('data-error', '')
    await expect(frame.locator('#save-status')).toContainText('충돌')
    await expect(frame.locator('#save-status')).toBeFocused()
    assert.equal(await frame.locator('#save-status').evaluate(el => getComputedStyle(el).whiteSpace), 'normal')
    await frame.locator('#save-status').click()
    await expect(frame.locator(':modal')).toHaveCount(0)
    await expect(frame.locator('#save-help-dialog, .nc-dialog')).toHaveCount(0)
    await page.unroute(pattern)
    await menu()
    console.log(name, 'save-as browser'); await frame.locator('#show-save-as').click()
    const copyName = `menu-copy-${name}.hwp`
    await frame.locator('#save-as-name').fill(copyName)
    await frame.locator('#save-as').click()
    await expect(frame.locator('#save-status')).toContainText(`새 파일 ${copyName}에 저장했습니다.`, { timeout: 30000 })
    await expect(frame.locator('#save-as-dialog')).not.toBeVisible()
    await context.request.delete(`${base}/remote.php/dav/files/p0-a/${copyName}`, { headers })
    await page.screenshot({ path: `${output}/${name}-editor.png` })
    await context.request.delete(dav, { headers }); dav = undefined
    const state = JSON.parse(readFileSync('artifacts/p4-state.json', 'utf8').replace(/^\uFEFF/, ''))
    await context.clearCookies()
    await page.goto(`${base}/login?redirect_url=${encodeURIComponent(`${new URL(base).pathname.replace(/\/$/, '')}/index.php/apps/nc-rhwp-editor/print`)}`)
    await page.locator('[name=user]').fill('p0-b')
    await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('[type=submit]').click()
    await page.waitForURL(url => !url.pathname.includes('login'), { waitUntil: 'load', timeout: 60000 })
    await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${state[scope]['read.hwp']}`)
    await expect(frame.locator('#copy')).toBeEnabled({ timeout: 120000 })
    await expect(frame.locator('#save')).toBeDisabled()
    await expect(frame.locator('#autosave')).toBeDisabled()
    await expect(frame.locator('#show-local-fonts')).toBeEnabled()
    assert.deepEqual(errors, [])
    results.push({ base, browser: name, result: 'PASS', checks: '전체 화면, 파일 메뉴, 도움말, 이름 입력, 자동 저장 토글, 다운로드, 저장, Ctrl+S, 충돌 안내, 다른 이름 저장, 읽기 전용' })
  } finally {
    if (dav) await context.request.delete(dav, { headers })
    await browser.close()
    writeFileSync(`${output}/results.json`, JSON.stringify(results, null, 2))
  }
}
console.log(JSON.stringify(results, null, 2))

finishEvidence()
