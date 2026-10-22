import { beginEvidence } from '../../tools/test-evidence.mjs'
const finishEvidence = beginEvidence(`artifacts/hwp-hwpx/e2e${process.env.P7_COMPAT ? '-compat' : ''}.json`)
import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'
import { assertStructurePreserved } from '../../tools/document-structure.mjs'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const bases = process.env.P7_COMPAT ? ['https://nextcloud33', 'https://nextcloud34/nextcloud'] : ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']
const results = []
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
mkdirSync('artifacts/hwp-hwpx', { recursive: true })
for (const base of bases) for (const [name, engine] of Object.entries({ chromium, firefox })) {
  const browser = await engine.launch()
  const context = await browser.newContext({ ignoreHTTPSErrors: true })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  const errors = [], external = [], csp = []
  page.on('pageerror', e => errors.push(e.message))
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.error(`CONVERT_CSP:${e.violatedDirective}:${e.blockedURI}`)))
  page.on('console', msg => { if (msg.text().startsWith('CONVERT_CSP:')) csp.push(msg.text()) })
  context.on('request', request => { if (new URL(request.url()).origin !== new URL(base).origin) external.push(request.url()) })
  const created = []
  let headers
  try {
    await page.goto(`${base}/login`)
    await page.locator('[name=user]').fill('p0-a')
    await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('[type=submit]').click()
    await page.waitForURL(url => !url.pathname.includes('/login'))
    headers = { requesttoken: await page.locator('head').getAttribute('data-requesttoken') }
    for (const sample of ['basic', 'table']) {
      const bytes = readFileSync(sample === 'basic' ? 'test_samples/public/p0-basic.hwp' : 'test_samples/public/p5/table.hwp')
      const stem = `hwp-hwpx-${name}-${sample}-${Date.now()}`
      const source = `${base}/remote.php/dav/files/p0-a/${stem}.hwp`
      const target = `${base}/remote.php/dav/files/p0-a/${stem}.hwpx`
      created.push(source, target)
      assert.ok((await context.request.put(source, { headers, data: bytes })).ok())
      const props = await context.request.fetch(source, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
      const id = (await props.text()).match(/<oc:fileid>(\d+)<\/oc:fileid>/)[1]
      await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${id}`)
      const frame = page.frameLocator('#rhwp-editor iframe')
      await expect(frame.locator('#save')).toBeEnabled({ timeout: 120000 })
      const menu = async () => { if (!await frame.locator('#save').isVisible()) await frame.locator('[data-menu=file] > .menu-title').click() }
      await menu()
      await frame.locator('#show-save-as').click()
      await expect(frame.locator('#save-as')).toBeEnabled()
      await frame.locator('#save-as-format').selectOption('hwpx')
      await frame.locator('#save-as-name').fill(`${stem}.hwpx`)
      const upload = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().includes('/copy'))
      await frame.locator('#save-as').click()
      const response = await upload
      assert.equal(response.status(), 201)
      const meta = await response.json()
      assert.equal(meta.format, 'hwpx')
      assert.notEqual(String(meta.fileId), id)
      await expect(frame.locator('#save-status')).toContainText('이후 저장은 이 파일')
      assert.ok(page.url().endsWith(`/editor/${meta.fileId}`))
      const converted = await context.request.get(target, { headers })
      assert.equal(converted.status(), 200)
      const originalDoc = new HwpDocument(bytes), outputDoc = new HwpDocument(await converted.body())
      try { assertStructurePreserved(originalDoc, outputDoc) } finally { originalDoc.free(); outputDoc.free() }
      await page.reload()
      await expect(frame.locator('#save')).toBeEnabled({ timeout: 120000 })
      await expect(page.locator('#document-name')).toHaveText(`${stem}.hwpx`)
      const input = frame.getByRole('textbox', { name: '문서 편집 입력', exact: true })
      await input.focus()
      await page.keyboard.press('Control+Home')
      const marker = `CONVERTED_${sample}_${name}_`
      await page.keyboard.type(marker)
      await page.keyboard.press('Control+s')
      await expect(frame.locator('#save-status')).toHaveText('Nextcloud에 저장했습니다.', { timeout: 120000 })
      const edited = new HwpDocument(await (await context.request.get(target, { headers })).body())
      try { assert.ok(edited.getTextFileUnicode().includes(marker)) } finally { edited.free() }
      assert.equal(hash(await (await context.request.get(source, { headers })).body()), hash(bytes), 'HWP 원본 바이트 보존')
      results.push({ base, browser: name, sample, result: 'PASS', checks: 'HWP→HWPX 실제 사본 저장·새 ID 전환·구조 보존·재열기·편집·Ctrl+S·원본 해시 보존' })
      console.log('PASS', base, name, sample)
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(csp, [])
    assert.deepEqual(external, [])
  } catch (error) {
    console.error('변환 시험 실패', base, name, await page.locator('body').innerText(), errors)
    await page.screenshot({ path: `artifacts/hwp-hwpx/${new URL(base).host}-${name}-failure.png` }).catch(() => {})
    throw error
  } finally {
    if (headers) for (const url of created) await context.request.delete(url, { headers }).catch(() => {})
    await browser.close()
    writeFileSync(`artifacts/hwp-hwpx/e2e${process.env.P7_COMPAT ? '-compat' : ''}.json`, JSON.stringify(results, null, 2))
  }
}

finishEvidence()
