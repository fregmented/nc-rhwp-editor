import { chromium, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { beginEvidence } from '../../tools/test-evidence.mjs'
const finishEvidence = beginEvidence('artifacts/review-fixes/history.json')
const browser = await chromium.launch(), results = []
const context = await browser.newContext({ ignoreHTTPSErrors: true })
const page = await context.newPage()
try {
  for (const user of ['p0-a', 'p0-b']) {
    await context.clearCookies()
    await page.goto('https://nextcloud/login')
    await page.locator('[name=user]').fill(user)
    await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('[type=submit]').click()
    await page.waitForURL(url => !url.pathname.includes('/login'))
    await page.goto('https://nextcloud/index.php/apps/nc-rhwp-editor/studio?chrome=embed')
    await page.waitForFunction(() => window.rhwpStudio?.nextcloudFonts)
    await page.locator('[data-menu=edit] > .menu-title').click()
    await expect(page.locator('[data-cmd="edit:document-history"]')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+Shift+h')
    await expect(page.locator('.history-dialog')).toHaveCount(0)
    results.push({ user, result: 'PASS', checks: '인증 쿠키 소실 후 계정 변경·이력 메뉴/단축키 차단' })
  }
} finally {
  mkdirSync('artifacts/review-fixes', { recursive: true })
  writeFileSync('artifacts/review-fixes/history.json', JSON.stringify(results, null, 2))
  await browser.close()
}
console.log('PASS: 계정 변경 후 내장 이력 UI 접근 차단')
finishEvidence()
