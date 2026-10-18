import { editorControl } from './editor-controls.mjs'
import { chromium, firefox } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const base = process.env.P6_BASE_URL || 'https://proxy/nextcloud'
const storage = process.env.P6_STORAGE || 's3rver-3.7.1'
const prefix = process.env.P6_PREFIX || 'p6'
const ids = JSON.parse(readFileSync(`artifacts/${prefix}-s3-state.json`, 'utf8').replace(/^\uFEFF/, ''))
const results = []
for (const [name, engine] of Object.entries({ chromium, firefox })) {
  const browser = await engine.launch(), context = await browser.newContext({ ignoreHTTPSErrors: true })
  const external = [], errors = [], csp = [], failedAssets = []
  try {
    const page = await context.newPage()
    context.on('request', request => { if (new URL(request.url()).origin !== new URL(base).origin) external.push(request.url()) })
    page.on('pageerror', error => errors.push(error.message))
    page.on('response', response => { if (response.url().includes('/js/studio/') && response.status() >= 400) failedAssets.push(response.status()) })
    await context.addInitScript(() => { addEventListener('securitypolicyviolation', event => console.error(`P6_CSP:${event.violatedDirective}`)) })
    page.on('console', event => { if (event.text().startsWith('P6_CSP:')) csp.push(event.text()) })
    page.on('dialog', dialog => dialog.accept())
    await page.goto(`${base}/login`)
    await page.locator('[name="user"]').fill('p0-a')
    await page.locator('[name="password"]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('button[type="submit"]').click()
    await page.waitForURL(url => !url.pathname.includes('/login'))
    const token = await page.locator('head').getAttribute('data-requesttoken')
    for (const format of ['hwp', 'hwpx']) {
      const id = ids[format === 'hwp' ? 'owner.hwp' : 'update.hwpx']
      await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${id}`)
      await (await editorControl(page, '#save:enabled')).waitFor({ timeout: 120_000 })
      const frame = page.frames().find(f => f.url().includes('/studio?'))
      assert.equal(new URL(frame.url()).origin, new URL(base).origin)
      const marker = `P6_${name}_${format}_${Date.now()}_`
      await frame.getByRole('textbox', { name: '문서 편집 입력', exact: true }).focus()
      await page.keyboard.press('Control+Home'); await page.keyboard.type(marker)
      const api = `${base}/index.php/apps/nc-rhwp-editor/api/files/${id}/content`
      const old = await context.request.get(api, { headers: { requesttoken: token } })
      assert.equal(old.status(), 200)
      assert.match(old.headers()['cache-control'], /no-store/)
      assert.equal(old.headers()['x-content-type-options'], 'nosniff')
      const bytes = await old.body(), etag = old.headers().etag
      await (await editorControl(page, '#save')).click()
      await (await editorControl(page, '#save-status')).filter({ hasText: /^Nextcloud에 저장했습니다\.$/ }).waitFor({ timeout: 60_000 })
      const current = await context.request.get(api, { headers: { requesttoken: token } })
      assert.equal(current.status(), 200); assert.notEqual(current.headers().etag, etag)
      const doc = new HwpDocument(await current.body())
      try { assert.ok(doc.getTextFileUnicode().includes(marker)) } finally { doc.free() }
      const stale = await context.request.put(api, { headers: { requesttoken: token, 'Content-Type': 'application/octet-stream', 'If-Match': etag }, data: bytes })
      assert.equal(stale.status(), 412)
      await page.reload(); await (await editorControl(page, '#save:enabled')).waitFor({ timeout: 120_000 })
      assert.deepEqual(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => r.scope)), [])
      results.push({ browser: name, format, primaryS3: storage, httpsReverseProxySubdir: true, editedBytesReloaded: true, staleRejected: true, serviceWorkers: 0 })
    }
    assert.deepEqual(external, []); assert.deepEqual(errors, []); assert.deepEqual(csp, []); assert.deepEqual(failedAssets, [])
  } finally { await context.close(); await browser.close() }
}
writeFileSync(`artifacts/${prefix}-e2e.json`, JSON.stringify(results, null, 2) + '\n')
console.log(`PASS: P6 HTTPS 프록시·Primary S3 ${results.length} 조합, 외부 요청·CSP·자산 오류 0`)
