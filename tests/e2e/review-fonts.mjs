import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { beginEvidence } from '../../tools/test-evidence.mjs'
const output = 'artifacts/review-fixes/fonts', family = 'Audit Local ExtraLight'
const finishEvidence = beginEvidence(`${output}/results.json`)
const browser = await chromium.launch()
const context = await browser.newContext({ ignoreHTTPSErrors: true })
const page = await context.newPage(), results = []
try {
  await page.goto('https://nextcloud/login')
  await page.locator('[name=user]').fill('p0-a')
  await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
  await page.locator('[type=submit]').click()
  await page.waitForURL(url => !url.pathname.includes('/login'))
  await page.goto('https://nextcloud/index.php/apps/nc-rhwp-editor/studio?chrome=embed&renderer=canvaskit')
  await page.waitForFunction(() => window.rhwpStudio?.nextcloudFonts)
  await page.evaluate(() => {
    let serial = 0
    window.reviewRpc = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++serial
      const timer = setTimeout(() => { window.removeEventListener('message', handler); reject(Error('RPC timeout')) }, 90000)
      const handler = event => {
        if (event.source !== window || event.data?.type !== 'rhwp-response' || event.data.id !== id) return
        clearTimeout(timer); window.removeEventListener('message', handler)
        event.data.error ? reject(Error(String(event.data.error))) : resolve(event.data.result)
      }
      window.addEventListener('message', handler)
      window.postMessage({ type: 'rhwp-request', id, method, params }, location.origin)
    })
  })
  const bytes = [...readFileSync('test_samples/public/output-basic.hwpx')]
  for (const weight of [200, 300, 500, 900]) for (const italicFace of [false, true]) {
    for (const [bold, italic] of [[false, false], [true, false], [false, true], [true, true]]) {
      await page.evaluate(() => window.rhwpStudio.nextcloudFonts.clear())
      await page.evaluate(data => window.reviewRpc('loadFile', { data, fileName: 'font.hwpx', skipUnsavedGuard: true, suppressDialogs: true }), bytes)
      await page.evaluate(data => window.rhwpStudio.nextcloudFonts.importFile(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer),
        readFileSync(`${output}/face-${weight}-${italicFace}.ttf`).toString('base64'))
      await page.getByRole('textbox', { name: '문서 편집 입력', exact: true }).focus()
      await page.keyboard.press('Control+Home'); await page.keyboard.press('Control+a')
      await page.locator('#font-name').selectOption(family)
      if (bold) await page.keyboard.press('Control+b')
      if (italic) await page.keyboard.press('Control+i')
      await expect.poll(async () => {
        const diagnostic = await page.evaluate(() => window.reviewRpc('getRendererDiagnostics', { page: 0 }))
        return diagnostic.page.canvaskit?.localTypefaceCount ?? 0
      }, { timeout: 30000 }).toBeGreaterThan(0)
      const trace = await page.evaluate(() => window.reviewRpc('getFontDecisionTrace', { page: 0, limits: { maxCharacters: 100 } }))
      const selected = trace.records.filter(record => record.document.face === 'Audit Local ExtraLight')
      assert.ok(selected.length > 0)
      assert.ok(selected.every(record => record.paint.canvaskit?.resolvedFamily === family
        || record.paint.canvaskit?.resolved === family), JSON.stringify(selected[0].paint))
      assert.ok(selected.some(record => record.paint.canvaskit?.capabilities?.includes('canvaskitGlyphCoverageObserved')))
      results.push({ weight, italicFace, bold, italic, result: 'PASS', paint: selected[0].paint })
      console.log('PASS:', weight, { italicFace, bold, italic })
    }
  }
  const error = await page.evaluate(async data => {
    try { await window.rhwpStudio.nextcloudFonts.importFile(new Uint8Array(data).buffer); return null }
    catch (error) { return error.message }
  }, [...readFileSync(`${output}/audit-name-amplification.ttf`)])
  assert.match(error, /한도/)
  await page.evaluate(() => window.rhwpStudio.nextcloudFonts.clear())
} finally {
  writeFileSync(`${output}/results.json`, JSON.stringify(results, null, 2))
  await browser.close()
}
assert.equal(results.length, 32)
finishEvidence()
console.log('PASS: CanvasKit 실제 face 선택 32조합·이름 디코딩 예산')
