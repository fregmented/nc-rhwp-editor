import { beginEvidence } from '../../tools/test-evidence.mjs'
import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fixtureHeaders } from './fixture-session.mjs'

const output = 'artifacts/p7-output'
const finishEvidence = beginEvidence(`${output}/results.json`)
mkdirSync(output, { recursive: true })
const prior = process.env.OUTPUT_RESUME ? JSON.parse(readFileSync(`${output}/results.json`)) : []
const results = [...new Map(prior.map(row => [`${row.base}:${row.browser}:${row.format}`, row])).values()]
const bases = process.env.OUTPUT_BASE ? [process.env.OUTPUT_BASE] : ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
for (const base of bases) for (const [browserName, engine] of Object.entries({ chromium, firefox })) {
  if (process.env.OUTPUT_BROWSER && browserName !== process.env.OUTPUT_BROWSER) continue
  const browser = await engine.launch()
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 } })
  const printed = [], errors = [], external = [], csp = [], failed = []
  await context.exposeFunction('recordPrint', data => printed.push(data))
  await context.addInitScript(() => {
    window.print = () => window.recordPrint({ pages: document.querySelectorAll('.page svg').length, text: [...document.querySelectorAll('.page svg text')].map(el => el.textContent).join('') })
    document.addEventListener('securitypolicyviolation', event => console.error(`OUTPUT_CSP:${event.violatedDirective}:${event.blockedURI}`))
  })
  context.on('request', req => { if (!['data:', 'blob:'].includes(new URL(req.url()).protocol) && new URL(req.url()).origin !== new URL(base).origin) external.push(req.url()) })
  context.on('response', response => { if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`) })
  const track = page => {
    page.on('pageerror', error => { errors.push(error.message); console.error('PAGEERROR', error.message) })
    page.on('console', msg => { if (msg.text().startsWith('OUTPUT_CSP:')) csp.push(msg.text()) })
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
    const headers = await fixtureHeaders(context, base)
    for (const format of ['hwp', 'hwpx']) {
      const label = `${new URL(base).pathname.startsWith('/nextcloud') ? 'subdir' : 'root'}-${browserName}-${format}`
      console.log('START', label)
      const filename = `output-${browserName}.${format}`
      const dav = `${base}/remote.php/dav/files/p0-a/${filename}`
      const source = readFileSync(`test_samples/public/output-basic.${format}`)
      // Firefox의 페이지 전환 뒤에는 해당 페이지의 현재 CSRF 토큰을 사용한다.
      Object.assign(headers, await fixtureHeaders(context, base))
      const created = await context.request.put(dav, { headers, data: source })
      assert.ok(created.ok(), `시험 복사본 생성 HTTP ${created.status()}: ${(await created.text()).slice(0, 600)}`)
      try {
        const props = await context.request.fetch(dav, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
        const id = (await props.text()).match(/<oc:fileid>(\d+)<\/oc:fileid>/)[1]
        await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${id}`)
        headers.requesttoken = await page.locator('head').getAttribute('data-requesttoken')
        const frame = page.frameLocator('#rhwp-editor iframe')
        await expect(frame.locator('#export-thumbnail')).toBeEnabled({ timeout: 120000 })
        console.log('LOADED', label)
        const input = frame.getByRole('textbox', { name: '문서 편집 입력', exact: true })
        await input.focus()
        await page.keyboard.press('Control+Home')
        await page.keyboard.type('OUTPUT_P7_')
        const state = () => frame.locator('body').evaluate(() => ({ dirty: window.rhwpStudio.nextcloudSafety.isDirty(), name: window.rhwpStudio.wasm?.fileName }))
        const before = await state()
        assert.equal(before.dirty, true)
        const menu = async () => { if (!await frame.locator('#export-thumbnail').isVisible()) await frame.locator('[data-menu="file"] > .menu-title').click() }
        await menu()
        const pngPromise = page.waitForEvent('download')
        await frame.locator('#export-thumbnail').click()
        const png = await pngPromise
        assert.equal(png.suggestedFilename(), filename.replace(/\.(hwp|hwpx)$/, '-thumbnail.png'))
        const pngBytes = readFileSync(await png.path())
        assert.equal(pngBytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
        const width = pngBytes.readUInt32BE(16), height = pngBytes.readUInt32BE(20)
        assert.ok(width > 0 && height > 0 && Math.max(width, height) <= 321, `${width}x${height}`)
        const pixels = await page.evaluate(async base64 => {
          const img = new Image(); img.src = `data:image/png;base64,${base64}`; await img.decode()
          const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height
          const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0)
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
          let ink = 0
          for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] && Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 200) ink++
          return ink
        }, pngBytes.toString('base64'))
        assert.ok(pixels > 5, '썸네일에 문서 내용이 있어야 한다')
        await png.saveAs(`${output}/${label}.png`)
        console.log('PNG', label, width, height)
        await menu()
        const docPromise = page.waitForEvent('download')
        await frame.locator('#export-doc').click()
        const doc = await docPromise
        assert.equal(doc.suggestedFilename(), filename.replace(/\.(hwp|hwpx)$/, '.doc'))
        const html = readFileSync(await doc.path(), 'utf8')
        assert.match(html, /urn:schemas-microsoft-com:office:word/)
        assert.match(html, /OUTPUT_P7_/)
        assert.ok(html.includes('한글'))
        console.log('DOC', label)
        await menu()
        await frame.locator('#export-pdf').click()
        await frame.getByRole('dialog', { name: 'PDF로 저장', exact: true }).locator('.dialog-footer .dialog-btn:not(.dialog-btn-primary)').click()
        await expect(frame.locator('#export-pdf')).toBeEnabled()
        console.log('PDF CANCEL', label)
        await menu()
        await frame.locator('#export-pdf').click()
        const count = printed.length
        await frame.getByRole('button', { name: '인쇄 창 열기', exact: true }).click()
        await expect.poll(() => printed.length).toBe(count + 1)
        assert.ok(printed.at(-1).pages > 0)
        assert.ok(printed.at(-1).text.includes('OUTPUT_P7_'))
        assert.ok(printed.at(-1).text.replace(/\s/g, '').includes('한글출력'), JSON.stringify(printed.at(-1).text))
        console.log('PDF PRINT', label)
        await expect(frame.locator('#export-pdf')).toBeEnabled()
        await menu()
        const popupPromise = context.waitForEvent('page')
        await frame.locator('#print-document').click()
        const popup = await popupPromise
        await expect(popup.locator('.page svg')).not.toHaveCount(0)
        assert.equal(new URL(popup.url()).origin, new URL(base).origin)
        const printText = await popup.locator('.page svg text').allTextContents()
        assert.ok(printText.join('').includes('OUTPUT_P7_'))
        assert.ok(printText.join('').replace(/\s/g, '').includes('한글출력'))
        assert.ok((await popup.locator('#rhwp-web-font-faces').textContent()).includes('@font-face'))
        await popup.screenshot({ path: `${output}/${label}-print.png`, fullPage: true })
        const printCount = printed.length
        await popup.locator('#print-btn').click()
        await expect.poll(() => printed.length).toBe(printCount + 1)
        if (browserName === 'chromium') {
          const pdf = await popup.pdf({ path: `${output}/${label}.pdf`, preferCSSPageSize: true, printBackground: true })
          assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
        }
        await popup.close()
        await input.focus()
        const shortcutPopup = context.waitForEvent('page')
        await page.keyboard.press('Control+p')
        const shortcut = await shortcutPopup
        await expect(shortcut.locator('.page svg')).not.toHaveCount(0)
        await shortcut.close()
        await expect(frame.locator('#print-document')).toBeEnabled({ timeout: 15000 })
        assert.deepEqual(await state(), before)
        assert.equal(hash(await (await context.request.get(dav)).body()), hash(source))
        // 생성 실패 후에도 다시 출력·저장할 수 있고 dirty가 유지된다.
        await frame.locator('body').evaluate(() => {
          const bridge = window.rhwpStudio.nextcloudSafety
          window.realOutput = bridge.output
          bridge.output = async () => { throw new Error('injected-output-failure') }
        })
        await menu(); await frame.locator('#export-thumbnail').click()
        await expect(frame.locator('#save-status')).toContainText('출력을 준비하지 못했습니다')
        await expect(frame.locator('#save')).toBeEnabled()
        assert.deepEqual(await state(), before)
        await frame.locator('body').evaluate(() => { window.rhwpStudio.nextcloudSafety.output = window.realOutput })
        assert.deepEqual(errors, []); assert.deepEqual(csp, []); assert.deepEqual(external, []); assert.deepEqual(failed, [])
        const previous = results.findIndex(row => row.base === base && row.browser === browserName && row.format === format)
        if (previous !== -1) results.splice(previous, 1)
        results.push({ base, browser: browserName, format, png: { width, height, ink: pixels }, result: 'PASS' })
        console.log('PASS', label)
      } finally { await context.request.delete(dav, { headers }) }
    }
  } finally {
    await browser.close()
    writeFileSync(`${output}/results.json`, JSON.stringify(results, null, 2))
  }
}

finishEvidence()
