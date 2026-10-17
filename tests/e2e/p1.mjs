import { chromium, firefox } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'

await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
mkdirSync('artifacts/p1', { recursive: true })
const results = []
try {
  for (const base of ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']) {
    for (const [name, engine] of Object.entries({ chromium, firefox })) {
      const browser = await engine.launch({ headless: true })
      try {
        const context = await browser.newContext({ acceptDownloads: true, locale: 'ko-KR', ignoreHTTPSErrors: true })
        const page = await context.newPage()
        const anonymous = await page.goto(`${base}/index.php/apps/nc-rhwp-editor/studio`)
        assert.ok(page.url().includes('/login'), `미인증 셸 차단: ${anonymous.status()}`)
        await page.goto(`${base}/login`)
        await page.locator('input[name="user"]').fill('p0-a')
        await page.locator('input[name="password"]').fill(process.env.P0_USER_PASSWORD)
        await page.locator('button[type="submit"]').click()
        await page.waitForURL(url => !url.pathname.includes('/login'))
        await page.waitForLoadState('networkidle')

        const external = [], errors = [], failed = [], requests = [], csp = []
        context.on('request', request => {
          requests.push(request.url())
          if (new URL(request.url()).origin !== new URL(base).origin) external.push(request.url())
        })
        page.on('pageerror', error => { errors.push(error.message); console.error('PAGE ERROR', error.message) })
        page.on('console', message => { if (message.type() === 'error') console.error('BROWSER', message.text()) })
        page.on('response', response => { if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`) })
        await context.addInitScript(() => {
          window.__cspErrors = []
          document.addEventListener('securitypolicyviolation', event => window.__cspErrors.push({ directive: event.violatedDirective, blocked: event.blockedURI }))
        })
        await page.goto(`${base}/index.php/apps/nc-rhwp-editor/poc`)
        try { await page.locator('#document:enabled').waitFor({ timeout: 90_000 }) }
        catch (error) {
          console.error(await page.locator('#status').textContent(), errors, failed)
          await page.screenshot({ path: 'artifacts/p1/failure.png' })
          throw error
        }
        const frame = page.frames().find(frame => frame.url().includes('/studio?'))
        assert.ok(frame)
        assert.equal(new URL(frame.url()).searchParams.get('chrome'), 'embed')
        assert.equal(new URL(frame.url()).origin, new URL(base).origin)
        for (const format of ['hwp', 'hwpx']) {
          const fixture = `test_samples/public/p0-basic.${format}`
          const before = createHash('sha256').update(readFileSync(fixture)).digest('hex')
          await page.locator('#document').setInputFiles(fixture)
          await page.locator('#export:enabled').waitFor({ timeout: 120_000 })
          const marker = `P1_${name}_${format}_edited`
          const textarea = frame.getByRole('textbox', { name: '문서 편집 입력', exact: true })
          await textarea.focus()
          await page.keyboard.press('Control+Home')
          await page.keyboard.type(marker)
          const downloadPromise = page.waitForEvent('download')
          await page.locator('#export').click()
          const download = await downloadPromise
          const target = `artifacts/p1/${name}-${base.includes('subdir') ? 'subdir' : 'root'}.${format}`
          await download.saveAs(target)
          const bytes = readFileSync(target)
          assert.ok(format === 'hwpx' ? bytes.subarray(0, 2).toString() === 'PK' : bytes.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1')
          const doc = new HwpDocument(bytes)
          try {
            const text = doc.getTextFileUnicode()
            assert.ok(text.includes(marker), '사용자 키보드 편집 내용 보존')
            assert.ok(text.includes('Nextcloud RHWP P0 synthetic fixture 2026'), '기존 텍스트 보존')
          } finally { doc.free() }
          await page.locator('#document').setInputFiles(target)
          await frame.getByRole('button', { name: /저장 안 함|Discard/, exact: true }).click({ timeout: 15_000 })
          await page.locator('#export:enabled').waitFor({ timeout: 120_000 })
          assert.equal(createHash('sha256').update(readFileSync(fixture)).digest('hex'), before)
          results.push({ browser: name, base, format, bytes: bytes.length, editedTextReload: 'PASS', fixtureUnchanged: true })
        }
        await frame.evaluate(() => document.fonts.ready)
        csp.push(...await page.evaluate(() => window.__cspErrors), ...await frame.evaluate(() => window.__cspErrors))
        assert.deepEqual(external, [])
        assert.deepEqual(errors, [])
        assert.deepEqual(failed, [])
        assert.deepEqual(csp, [])
        assert.ok(requests.some(url => url.includes('.wasm')), 'WASM 로딩')
        const fonts = await frame.evaluate(() => [...document.fonts].filter(font => font.status === 'loaded').map(font => font.family))
        assert.ok(fonts.some(font => font.includes('함초롬바탕')), '번들 바탕 폰트 로딩')
        assert.ok(fonts.some(font => font.includes('함초롬돋움')), '번들 돋움 폰트 로딩')
        assert.ok(!requests.some(url => /sw\.js|manifest\.webmanifest|registerSW/.test(url)))
        assert.equal(await frame.evaluate(() => isSecureContext), true)
        assert.equal(await frame.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0)
        await page.screenshot({ path: `artifacts/p1/${name}-${base.includes('subdir') ? 'subdir' : 'root'}.png` })
        results.push({ browser: name, base, externalRequests: external.length, cspErrors: csp.length, failedResponses: failed.length, serviceWorkers: 0, loadedFonts: fonts, network: requests })
      } finally { await browser.close() }
    }
  }
  console.log('P1: Chromium/Firefox × root/subdir × HWP/HWPX PASS')
} finally {
  writeFileSync('artifacts/p1/results.json', JSON.stringify(results, null, 2) + '\n')
}
