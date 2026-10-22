import { beginEvidence } from '../../tools/test-evidence.mjs'
import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fixtureHeaders } from './fixture-session.mjs'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const output = 'artifacts/p7-fonts'
const finishEvidence = beginEvidence(`${output}/results.json`)
mkdirSync(output, { recursive: true })
const prior = process.env.FONT_RESUME ? JSON.parse(readFileSync(`${output}/results.json`)) : []
const results = [...new Map(prior.map(row => [`${row.base}:${row.browser}:${row.format}`, row])).values()]
const bases = process.env.FONT_BASE ? [process.env.FONT_BASE] : ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']
const fontPath = '.upstream/build-source/ttfs/opensource/NotoSansKR-Regular.ttf'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
for (const base of bases) for (const [name, engine] of Object.entries({ chromium, firefox })) {
  if (process.env.FONT_BROWSER && name !== process.env.FONT_BROWSER) continue
  const browser = await engine.launch()
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 } })
  if (name === 'chromium') await context.grantPermissions(['local-fonts'], { origin: new URL(base).origin })
  await context.addInitScript(() => {
    window.fontQueries = 0
    const query = window.queryLocalFonts
    if (query) window.queryLocalFonts = (...args) => { window.fontQueries++; return query.apply(window, args) }
    document.addEventListener('securitypolicyviolation', event => console.error(`FONT_CSP:${event.violatedDirective}:${event.blockedURI}`))
  })
  const errors = [], csp = [], external = [], writes = []
  context.on('request', req => {
    const url = new URL(req.url())
    if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== new URL(base).origin) external.push(req.url())
    if (req.method() === 'PUT' && url.pathname.includes('/apps/nc-rhwp-editor/api/')) writes.push(req.url())
  })
  context.on('response', async response => {
    if (response.request().method() === 'PUT' && response.url().includes('/apps/nc-rhwp-editor/api/') && response.status() >= 400) {
      const cookie = (await response.request().allHeaders()).cookie ?? ''
      const names = cookie.split(';').map(part => part.trim().split('=')[0]).filter(name => name.includes('sameSiteCookie'))
      console.error('SAVEFAIL', response.status(), (await response.text()).slice(0, 500), { sameSiteCookieNames: names })
    }
  })
  const track = page => {
    page.on('pageerror', error => { errors.push(error.message); console.error('PAGEERROR', error.message) })
    page.on('console', message => { if (message.text().startsWith('FONT_CSP:')) csp.push(message.text()) })
    page.on('dialog', dialog => dialog.accept())
  }
  context.on('page', track)
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  try {
    await page.goto(`${base}/login?redirect_url=${encodeURIComponent(`${new URL(base).pathname.replace(/\/$/, '')}/index.php/apps/nc-rhwp-editor/studio?chrome=embed`)}`)
    await page.locator('[name=user]').fill('p0-a')
    await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('[type=submit]').click()
    await page.waitForURL(url => !url.pathname.includes('/login'), { waitUntil: 'load', timeout: 60000 })
    for (const format of ['hwp', 'hwpx']) {
      console.log('START', base, name, format)
      const headers = await fixtureHeaders(context, base)
      const source = readFileSync(`test_samples/public/output-basic.${format}`)
      const dav = `${base}/remote.php/dav/files/p0-a/font-${name}.${format}`
      const put = await context.request.put(dav, { headers, data: source })
      if (!put.ok()) console.error('FIXTUREFAIL', put.status(), (await put.text()).slice(0, 500), (await context.cookies()).filter(cookie => cookie.name.includes('sameSiteCookie')).map(({ name, path, sameSite }) => ({ name, path, sameSite })))
      assert.ok(put.ok(), `fixture HTTP ${put.status()}`)
      try {
        const props = await context.request.fetch(dav, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
        const id = (await props.text()).match(/<oc:fileid>(\d+)<\/oc:fileid>/)[1]
        await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${id}`)
        headers.requesttoken = await page.locator('head').getAttribute('data-requesttoken')
        const frame = page.frameLocator('#rhwp-editor iframe')
        await expect(frame.locator('#show-local-fonts')).toBeEnabled({ timeout: 120000 })
        const state = () => frame.locator('body').evaluate(() => ({ dirty: window.rhwpStudio.nextcloudSafety.isDirty(), fonts: window.rhwpStudio.nextcloudFonts.state(), queries: window.fontQueries }))
        const initial = await state()
        assert.equal(initial.queries, 0, '사용자 클릭 전 설치 글꼴 조회 금지')
        assert.equal(initial.dirty, false)
        const initialFamily = await frame.locator('#font-name').inputValue()
        const menu = async () => { if (!await frame.locator('#show-local-fonts').isVisible()) await frame.locator('[data-menu=file] > .menu-title').click() }
        await menu(); await frame.locator('#show-local-fonts').click()
        await expect(frame.locator('#local-font-panel')).toBeVisible()
        await frame.locator('#detect-local-fonts').click()
        await expect(frame.locator('#local-font-status')).toContainText('개 감지 글꼴')
        const detected = await state()
        console.log('DETECTED', name, detected.fonts.method, detected.fonts.count)
        if (name === 'chromium') { assert.ok(detected.queries > 0); assert.ok(detected.fonts.count > 0) }
        else assert.equal(detected.fonts.method, 'font-presence-probe')
        assert.equal(detected.dirty, false)
        await frame.locator('#local-font-file').setInputFiles(fontPath)
        await expect(frame.locator('#local-font-status')).toContainText('1개 파일 글꼴')
        const imported = await state()
        const family = imported.fonts.imported[0]
        assert.ok(family)
        assert.equal(imported.dirty, false)
        await expect(frame.locator('#font-name')).toHaveValue(initialFamily)
        assert.ok(await frame.locator('#font-name option').evaluateAll((options, name) => options.some(option => option.value === name), family))
        assert.ok(await frame.locator('body').evaluate(family => document.fonts.check(`16px "${family}"`), family))
        console.log('IMPORTED', name, family)
        await frame.locator('#local-font-file').setInputFiles('.upstream/build-source/ttfs/opensource/SourceHanSerifK-OldHangul-subset.otf')
        await expect(frame.locator('#local-font-status')).toContainText('2개 파일 글꼴')
        const otfFamily = (await state()).fonts.imported[1]
        assert.ok(otfFamily)
        assert.ok(await frame.locator('body').evaluate(family => document.fonts.check(`16px "${family}"`), otfFamily))
        const input = frame.getByRole('textbox', { name: '문서 편집 입력', exact: true })
        await input.focus(); await page.keyboard.press('Control+Home'); await page.keyboard.type('LOCAL_FONT_')
        await page.keyboard.press('Control+a')
        await frame.locator('#font-name').selectOption(family)
        await expect(frame.locator('#font-name')).toHaveValue(family)
        await menu()
        await frame.locator('#local-font-file').setInputFiles(fontPath)
        await expect(frame.locator('#local-font-status')).toContainText('이미 불러와져 있습니다')
        assert.equal((await state()).fonts.imported.length, 2)
        await frame.locator('#local-font-file').setInputFiles({ name: 'broken.ttf', mimeType: 'font/ttf', buffer: Buffer.from('not-a-font') })
        await expect(frame.locator('#local-font-status')).toContainText('불러오지 못했습니다')
        assert.equal((await state()).dirty, true)
        assert.equal((await state()).fonts.imported.length, 2)
        await frame.locator('#local-font-file').setInputFiles({ name: 'large.ttf', mimeType: 'font/ttf', buffer: Buffer.alloc(16 * 1024 * 1024 + 1) })
        await expect(frame.locator('#local-font-status')).toContainText('16 MiB')
        if (name === 'chromium') {
          await frame.locator('body').evaluate(() => { window.savedFontQuery = window.queryLocalFonts; window.queryLocalFonts = async () => { throw new DOMException('Denied', 'NotAllowedError') } })
          await frame.locator('#detect-local-fonts').click()
          await expect(frame.locator('#local-font-status')).toContainText('로컬 글꼴 접근을 허용')
          assert.equal((await state()).fonts.imported.length, 2)
          await frame.locator('body').evaluate(() => { window.queryLocalFonts = window.savedFontQuery })
        }
        assert.equal(sha(await (await context.request.get(dav)).body()), sha(source))
        await page.screenshot({ path: `${output}/${new URL(base).pathname.startsWith('/nextcloud') ? 'subdir' : 'root'}-${name}-${format}.png` })
        const popupPromise = context.waitForEvent('page')
        await frame.locator('#print-document').click()
        const popup = await popupPromise
        await expect(popup.locator('.page svg')).not.toHaveCount(0)
        assert.ok((await popup.locator('#nc-local-font-faces').textContent()).includes('@font-face'))
        await popup.evaluate(() => document.fonts.ready)
        assert.ok(await popup.evaluate(family => document.fonts.check(`16px "${family}"`), family))
        await popup.close()
        await expect(frame.locator('#show-local-fonts')).toBeEnabled({ timeout: 15000 })
        await menu()
        await frame.locator('#clear-local-fonts').click()
        await expect(frame.locator('#local-font-status')).toContainText('0개 파일 글꼴 · 0개 감지 글꼴')
        assert.equal((await state()).dirty, true)
        assert.equal((await state()).fonts.stored, false)
        await expect(frame.locator('#font-name')).toHaveValue(family)
        assert.equal(await frame.locator('#nc-local-font-faces').textContent(), '')
        await expect(frame.locator('#save')).toBeEnabled()
        assert.deepEqual(errors, []); assert.deepEqual(csp, []); assert.deepEqual(external, []); assert.deepEqual(writes, [])
        await frame.locator('#save').click()
        await expect(frame.locator('#save-status')).toHaveText('Nextcloud에 저장했습니다.', { timeout: 30000 })
        const saved = await (await context.request.get(dav)).body()
        assert.notEqual(sha(saved), sha(source))
        assert.ok(saved.length < readFileSync(fontPath).length, '글꼴 바이트를 문서에 포함하지 않는다')
        const reopened = new HwpDocument(saved)
        try {
          assert.ok(reopened.getTextFileUnicode().includes('LOCAL_FONT_'))
          assert.ok(JSON.parse(reopened.getDocumentInfo()).fontsUsed.includes(family))
        } finally { reopened.free() }
        writes.length = 0
        await page.reload()
        await expect(frame.locator('#show-local-fonts')).toBeEnabled({ timeout: 120000 })
        assert.equal((await state()).fonts.imported.length, 0, '다시 열면 파일 글꼴은 재선택해야 한다')
        assert.equal((await state()).dirty, false)
        const previous = results.findIndex(row => row.base === base && row.browser === name && row.format === format)
        if (previous !== -1) results.splice(previous, 1)
        results.push({ base, browser: name, format, method: detected.fonts.method, detected: detected.fonts.count, imported: [family, otfFamily], result: 'PASS' })
        console.log('PASS', base, name, format)
      } finally { await context.request.delete(dav, { headers }) }
    }
  } finally { await browser.close(); writeFileSync(`${output}/results.json`, JSON.stringify(results, null, 2)) }
}

finishEvidence()
