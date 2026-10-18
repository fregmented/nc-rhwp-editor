import { chromium, firefox, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const base = process.env.EDITOR_TEST_BASE || 'https://nextcloud'
const scope = new URL(base).pathname.startsWith('/nextcloud') ? 'subdir' : 'root'
const out = `artifacts/startup/${scope}`
mkdirSync(out, { recursive:true })
const state = JSON.parse(readFileSync('artifacts/p4-state.json','utf8').replace(/^\uFEFF/,''))
const results = []
for (const [name, engine] of Object.entries({chromium, firefox})) {
  const browser = await engine.launch()
  const page = await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1280,height:900}})
  page.setDefaultTimeout(15000)
  let release
  const gate = new Promise(resolve=>release=resolve)
  const errors = []
  page.on('pageerror', error=>errors.push(error.message))
  try {
    await page.goto(`${base}/login`)
    await page.locator('[name=user]').fill('p0-a')
    await page.locator('[name=password]').fill(process.env.P0_USER_PASSWORD)
    await page.locator('[type=submit]').click()
    await page.waitForURL(url=>!url.pathname.includes('login'))
    await page.route('**/js/editor.js?v=*', async route=>{await gate; await route.continue()})
    await page.goto(`${base}/index.php/apps/nc-rhwp-editor/editor/${state[scope]['owner.hwp']}`,{waitUntil:'commit'})
    await page.locator('#save-as-template').waitFor({state:'attached'})
    // 호스트 JS가 지연되고 Nextcloud CSS가 적용된 단계에도 저장 UI를 문서에 노출하지 않는다.
    assert.equal(await page.locator('#save-as-dialog').count(),0)
    assert.equal(await page.locator('#save-as-template').evaluate(el=>el.content.querySelectorAll('#save-as-dialog').length),1)
    await expect(page.locator(':modal')).toHaveCount(0)
    release()
    const frame=page.frameLocator('#rhwp-editor iframe')
    await expect(frame.locator('#show-save-as')).toBeEnabled({timeout:120000})
    await expect(frame.locator('#save-as-dialog')).not.toBeVisible()
    await expect(frame.locator(':modal')).toHaveCount(0)
    await page.screenshot({path:`${out}/${name}-loaded.png`})
    await frame.locator('[data-menu=file] > .menu-title').click()
    await frame.locator('#show-save-as').click()
    await expect(frame.locator('#save-as-dialog')).toBeVisible()
    await expect(frame.locator(':modal')).toHaveCount(1)
    await expect(frame.locator('#save-as')).toBeEnabled()
    await expect(frame.locator('#save-as-name')).toBeFocused()
    await frame.locator('#save-as-name').fill('invalid.txt')
    await frame.locator('#save-as').click()
    await expect(frame.locator('#save-as-error')).toContainText('확장자')
    await frame.locator('#cancel-save-as').click()
    await expect(frame.locator('#save-as-dialog')).not.toBeVisible()
    assert.equal(await frame.locator('#save-as-dialog').evaluate(el=>getComputedStyle(el).display),'none')
    await expect(frame.locator(':modal')).toHaveCount(0)
    assert.deepEqual(errors,[])
    results.push({base,browser:name,result:'PASS',checks:'호스트 JS 지연 중 저장 UI DOM 미노출, 로드 후 모달 없음, 저장 버튼에서만 열림, 입력·검증·닫기 유지'})
  } finally {
    release()
    await browser.close()
    writeFileSync(`${out}/results.json`,JSON.stringify(results,null,2))
  }
}
console.log(JSON.stringify(results,null,2))
