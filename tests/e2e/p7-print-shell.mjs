import { chromium, request } from '@playwright/test'
import assert from 'node:assert/strict'
const browser = await chromium.launch()
try {
  for (const base of ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']) {
    const url = `${base}/index.php/apps/nc-rhwp-editor/print`
    const anonymous = await request.newContext({ ignoreHTTPSErrors: true })
    try {
      const denied = await anonymous.get(url, { maxRedirects: 0 })
      assert.ok([302, 303, 401].includes(denied.status()), `미인증 응답 HTTP ${denied.status()}`)
      if (denied.status() !== 401) assert.ok(denied.headers().location.includes('/login'))
    } finally { await anonymous.dispose() }
    const context = await browser.newContext({ ignoreHTTPSErrors: true })
    try {
      const page = await context.newPage()
      await page.goto(`${base}/login`)
      await page.locator('[name=user]').fill('p0-a')
      await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
      await page.locator('[type=submit]').click()
      await page.waitForURL(url => !url.pathname.includes('/login'))
      const shell = await context.request.get(url)
      assert.equal(shell.status(), 200)
      assert.match(shell.headers()['cache-control'], /no-store/)
      assert.equal(shell.headers()['x-content-type-options'], 'nosniff')
      assert.ok(shell.headers()['content-security-policy'])
      assert.match(await shell.text(), /print-loading-message/)
      console.log('PASS: 인쇄 셸 미인증 거절·로그인 접근·no-store/nosniff/CSP', base)
    } finally { await context.close() }
  }
} finally { await browser.close() }
