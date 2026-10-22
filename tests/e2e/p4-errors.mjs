import { editorControl } from './editor-controls.mjs'
import { chromium, firefox, expect } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const state = JSON.parse(readFileSync('artifacts/p4-state.json','utf8').replace(/^\uFEFF/,''))
const results = []
try {
  for (const base of ['https://nextcloud','https://nextcloud-subdir/nextcloud']) {
    const install = base.includes('subdir') ? 'subdir' : 'root'
    for (const [name, engine] of Object.entries({chromium,firefox})) {
      const browser = await engine.launch()
      try {
        const page = await browser.newPage({ignoreHTTPSErrors:true})
        await page.goto(`${base}/login`)
        await page.locator('[name=user]').fill('p0-a')
        await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
        await page.locator('button[type=submit]').click()
        await page.waitForURL(url => !url.pathname.includes('/login'))
        const id = state[install]['invalid.hwp']
        await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${id}`)
        await expect((await editorControl(page, '#save-status'))).toContainText('지원하지 않거나 손상된 문서')
        await expect((await editorControl(page, '#save-status'))).toHaveAttribute('role','alert')
        assert.equal(await page.evaluate(() => document.activeElement.id),'save-status')
        await expect((await editorControl(page, '#save'))).toBeDisabled()
        await expect((await editorControl(page, '#copy'))).toBeDisabled()
        await expect(page.locator('#document-mode')).toHaveText('열기 불가')
        await page.screenshot({path:`artifacts/p4/${name}-${install}-error.png`})
        await page.route(`**/apps/nc-rhwp-editor/api/files/${id}/meta`, route => route.fulfill({status:500,contentType:'application/json',body:'{"code":"internal_error"}'}))
        await page.reload()
        await expect((await editorControl(page, '#save-status'))).toContainText('통신 또는 서버 오류로 문서를 열지 못했습니다')
        await expect((await editorControl(page, '#save-status'))).not.toContainText('저장 결과')
        await page.route(`**/apps/nc-rhwp-editor/api/files/${id}/meta`, route => route.fulfill({status:503,contentType:'application/json',body:'{"code":"invalid_size_configuration"}'}))
        await page.reload()
        await expect((await editorControl(page, '#save-status'))).toContainText('max_document_bytes')
        await expect((await editorControl(page, '#save-status'))).toContainText('16777216')
        await expect((await editorControl(page, '#save-status'))).toContainText('104857600')
        await expect((await editorControl(page, '#save'))).toBeDisabled()
        await expect((await editorControl(page, '#copy'))).toBeDisabled()
        results.push({base,browser:name,scenario:'손상 문서·초기 서버 오류 안내·포커스',passed:true})
        console.log(`PASS ${name} ${install} errors`)
      } finally { await browser.close() }
    }
  }
} finally { writeFileSync('artifacts/p4/errors.json',JSON.stringify(results,null,2)) }
