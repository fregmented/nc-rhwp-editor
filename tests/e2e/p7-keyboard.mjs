import { beginEvidence } from '../../tools/test-evidence.mjs'
const finishEvidence = beginEvidence('artifacts/p7/keyboard.json')
import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
const results = []
for (const base of ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']) {
  for (const [name, engine] of Object.entries({ chromium, firefox })) {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({ ignoreHTTPSErrors: true })
      await page.goto(`${base}/login`)
      await page.locator('[name=user]').fill('p0-a')
      await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
      await page.locator('[type=submit]').click()
      await page.waitForURL(url => !url.pathname.includes('/login'))
      await page.goto(`${base}/index.php/apps/files/files?dir=/rhwp-p2`)
      const row = page.locator('tr[data-cy-files-list-row-name="owner.hwp"]')
      await row.getByText('owner', { exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'owner.hwp — RHWP 편집기', exact: true })
      const close = dialog.getByRole('button', { name: '편집기 닫기', exact: true })
      const studio = page.frameLocator('#rhwp-modal > iframe').frameLocator('#rhwp-editor iframe')
      await expect(studio.locator('#save')).toBeEnabled({ timeout: 120000 })
      await close.focus()
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab')
        assert.equal(await dialog.evaluate(el => el.contains(document.activeElement)), true, 'Tab 탐색은 모달 내부에 머묾')
      }
      await close.focus()
      console.log('KEYBOARD-STATE', base, name, await studio.locator('#save-status').textContent())
      page.once('dialog', dialog => { console.log('KEYBOARD-DIALOG', dialog.type(), dialog.message()); void dialog.accept() })
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      assert.equal(await row.evaluate(el => el.contains(document.activeElement)), true)
      await page.keyboard.press('Enter')
      await expect(dialog).toBeVisible()
      await close.focus()
      await page.keyboard.press('Enter')
      await expect(dialog).toHaveCount(0)
      results.push({ base, browser: name, result: 'PASS', checks: 'Tab 격리·Esc 종료·행 포커스 복원·Enter 기본 열기·Enter 종료/로딩 중 닫기' })
      console.log('PASS', base, name)
    } finally {
      await browser.close()
      writeFileSync('artifacts/p7/keyboard.json', JSON.stringify(results, null, 2))
    }
  }
}

finishEvidence()
