import { editorControl } from './editor-controls.mjs'
import { chromium, firefox } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'

await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const state = JSON.parse(readFileSync('artifacts/p3-state.json', 'utf8').replace(/^\uFEFF/, ''))
const results = []
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const originals = Object.fromEntries(['hwp', 'hwpx'].map(f => [f, hash(readFileSync(`test_samples/public/p0-basic.${f}`))]))
mkdirSync('artifacts/p3', { recursive: true })
function text(bytes) {
  const doc = new HwpDocument(bytes)
  try { return doc.getTextFileUnicode() } finally { doc.free() }
}
// 프로덕션 엔진 상태에는 손대지 않고 실제 IndexedDB 복구본을 관찰한다.
async function drafts(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('rhwpStudioAutosave', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' })
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const get = db.transaction('drafts').objectStore('drafts').getAll()
      get.onsuccess = () => { resolve(get.result.map(row => ({ id: row.id, name: row.fileName, hash: Array.from(new Uint8Array(row.data)) }))); db.close() }
      get.onerror = () => { reject(get.error); db.close() }
    }
  }))
}
async function until(check, message, timeout = 30_000) {
  const end = Date.now() + timeout
  while (Date.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 250)) }
  throw new Error(message)
}
try {
  for (const base of ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']) {
    const ids = state[base.includes('subdir') ? 'subdir' : 'root']
    for (const [browserName, engine] of Object.entries({ chromium, firefox })) {
      const browser = await engine.launch()
      const context = await browser.newContext({ ignoreHTTPSErrors: true, acceptDownloads: true })
      let page
      try {
        page = await context.newPage()
        await page.goto(`${base}/login`)
        await page.locator('input[name="user"]').fill('p0-a')
        await page.locator('input[name="password"]').fill(process.env.P0_USER_PASSWORD)
        await page.locator('button[type="submit"]').click()
        await page.waitForURL(url => !url.pathname.includes('/login'))
        const token = await page.locator('head').getAttribute('data-requesttoken')
        const api = name => `${base}/index.php/apps/nc-rhwp-editor/api/files/${ids[name]}/content`
        const apiPattern = name => `**/apps/nc-rhwp-editor/api/files/${ids[name]}/content`
        const editorUrl = name => `${base}/index.php/apps/nc-rhwp-editor/editor/${ids[name]}`
        const external = [], errors = [], csp = []
        const studioFailures = []
        await context.addInitScript(() => document.addEventListener('securitypolicyviolation', event => {
          console.error(`P3_CSP:${event.violatedDirective}:${event.blockedURI}`)
        }))
        context.on('request', request => { if (new URL(request.url()).origin !== new URL(base).origin) external.push(request.url()) })
        page.on('pageerror', error => errors.push(error.message))
        page.on('console', msg => { if (msg.text().startsWith('P3_CSP:')) csp.push(msg.text()) })
        page.on('response', response => { if (response.url().includes('/js/studio/') && response.status() >= 400) studioFailures.push(response.status()) })
        page.on('response', async response => {
          if (response.request().method() === 'PUT' && response.url().includes('/apps/nc-rhwp-editor/api/')) {
            const meta = await response.json().catch(() => ({}))
            console.log(`PUT ${response.status()} file=${meta.fileId ?? '-'} etag=${response.headers().etag ?? '-'} bodyEtag=${meta.etag ?? '-'}`)
          }
        })
        async function get(name) {
          const response = await context.request.get(api(name), { headers: { requesttoken: token } })
          assert.equal(response.status(), 200)
          return { bytes: await response.body(), etag: response.headers().etag }
        }
        async function open(name) {
          await page.goto(editorUrl(name))
          try { await (await editorControl(page, '#copy:enabled')).waitFor({ timeout: 120_000 }) }
          catch (error) { console.error(await (await editorControl(page, '#save-status')).textContent(), errors, csp); throw error }
          return page.frames().find(frame => frame.url().includes('/studio?'))
        }
        async function edit(frame, marker) {
          const input = frame.getByRole('textbox', { name: '문서 편집 입력', exact: true })
          await input.focus()
          await page.keyboard.press('Control+Home')
          await page.keyboard.type(marker)
        }
        async function warning(expected) {
          // DOM에서 가짜 dirty를 만들지 않고 실제 beforeunload 이벤트 취소를 관찰한다.
          const frame = page.frames().find(frame => frame.url().includes('/studio?'))
          const dirty = await frame.evaluate(() => {
            const event = new Event('beforeunload', { cancelable: true })
            window.dispatchEvent(event)
            return event.defaultPrevented
          })
          assert.equal(dirty, expected, 'Studio dirty / 종료 경고')
        }
        for (const [name, format] of [['owner.hwp', 'hwp'], ['update.hwpx', 'hwpx']]) {
          const before = await get(name)
          const frame = await open(name)
          const marker = `P3_${browserName}_${format}_`
          await edit(frame, marker)
          await warning(true)
          await until(async () => (await drafts(page)).some(row => row.name === name), '편집 복구 draft 생성')
          const draft = (await drafts(page)).find(row => row.name === name)
          // 응답 대기 동안 iframe 편집·중복 클릭을 차단한다.
          let puts = 0, release
          const gate = new Promise(resolve => { release = resolve })
          const handler = async route => { puts++; await gate; await route.continue() }
          await page.route(apiPattern(name), async route => route.request().method() === 'PUT' ? handler(route) : route.continue())
          await (await editorControl(page, '#save')).click()
          await until(() => puts === 1, 'PUT 요청')
          assert.equal(await (await editorControl(page, '#save')).isDisabled(), true)
          assert.equal(await page.locator('#rhwp-editor iframe').evaluate(el => el.inert), true)
          assert.equal(await page.locator('#rhwp-host').getAttribute('aria-busy'), 'true')
          assert.deepEqual((await drafts(page)).find(row => row.id === draft.id), draft, 'PUT 응답 전 draft 유지')
          await page.keyboard.type('SHOULD_NOT_APPEAR_DURING_SAVE')
          await (await editorControl(page, '#save')).dispatchEvent('click')
          assert.equal(puts, 1)
          release()
          await (await editorControl(page, '#save-status')).filter({ hasText: /^Nextcloud에 저장했습니다\.$/ }).waitFor()
          await page.unroute(apiPattern(name))
          assert.equal(puts, 1)
          assert.equal(await page.locator('#rhwp-editor iframe').evaluate(el => el.inert), false)
          await warning(false)
          assert.ok(!(await drafts(page)).some(row => row.id === draft.id), '성공 후 draft 삭제')
          const saved = await get(name)
          assert.notEqual(saved.etag, before.etag)
          assert.ok(text(saved.bytes).includes(marker))
          assert.ok(!text(saved.bytes).includes('SHOULD_NOT_APPEAR_DURING_SAVE'))
          assert.ok(text(saved.bytes).includes('Nextcloud RHWP P0 synthetic fixture 2026'))
          assert.ok(format === 'hwp' ? saved.bytes.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1' : saved.bytes.subarray(0, 2).toString() === 'PK')
          // 새 편집의 실패 후 재시도는 직전 성공에서 받은 ETag로 저장한다.
          await edit(frame, `${marker}RETRY_`)
          await page.route(apiPattern(name), route => route.request().method() === 'PUT'
            ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"internal_error"}' }) : route.continue())
          await (await editorControl(page, '#save')).click()
          await (await editorControl(page, '#save-status')).filter({ hasText: '편집 내용을 유지' }).waitFor()
          assert.equal(hash((await get(name)).bytes), hash(saved.bytes))
          await warning(true)
          await page.unroute(apiPattern(name))
          await (await editorControl(page, '#save')).click()
          await (await editorControl(page, '#save-status')).filter({ hasText: /^Nextcloud에 저장했습니다\.$/ }).waitFor()
          assert.ok(text((await get(name)).bytes).includes(`${marker}RETRY_`))
          await warning(false)
          await open(name)
          // 다시 열린 엔진에서 export한 사본도 실제 저장 텍스트를 포함해야 한다.
          const downloadPromise = page.waitForEvent('download')
          await (await editorControl(page, '#copy')).click()
          const download = await downloadPromise
          const path = `artifacts/p3/${browserName}-${base.includes('subdir') ? 'subdir' : 'root'}.${format}`
          await download.saveAs(path)
          assert.ok(text(readFileSync(path)).includes(marker))
          assert.ok(text(readFileSync(path)).includes(`${marker}RETRY_`))
          assert.ok(!text(readFileSync(path)).includes('SHOULD_NOT_APPEAR_DURING_SAVE'))
          results.push({ base, browser: browserName, format, roundTrip: true, retryAfterFailure: true, refreshedEtag: true, duplicatePut: puts, draftRemovedAfterSuccess: true })
          console.log(`PASS: ${browserName} ${base} ${format} 저장/실패 후 재시도/재열기`)
          // 다운로드에 따른 호스트의 보수적 이탈 경고를 받아들인다.
          page.once('dialog', dialog => dialog.accept())
        }

        // 실제 다른 클라이언트가 변경한 revision에 대한 stale 저장.
        let frame = await open('race.hwpx')
        await edit(frame, `P3_CONFLICT_${browserName}_`)
        await until(async () => (await drafts(page)).some(row => row.name === 'race.hwpx'), '충돌 draft 생성')
        const originalDraft = (await drafts(page)).find(row => row.name === 'race.hwpx')
        const current = await get('race.hwpx')
        const updated = new HwpDocument(current.bytes)
        let winner
        try { updated.insertText(0, 0, 0, 'OTHER_WRITER_'); winner = Buffer.from(updated.exportHwpx()) } finally { updated.free() }
        const rival = await context.request.put(api('race.hwpx'), { headers: { requesttoken: token, 'Content-Type': 'application/octet-stream', 'If-Match': current.etag }, data: winner })
        assert.equal(rival.status(), 200)
        await (await editorControl(page, '#save')).click()
        await (await editorControl(page, '#save-status')).filter({ hasText: '충돌했습니다' }).waitFor()
        assert.equal(hash((await get('race.hwpx')).bytes), hash(winner))
        await warning(true)
        assert.deepEqual((await drafts(page)).find(row => row.id === originalDraft.id), originalDraft)
        assert.equal(await (await editorControl(page, '#copy')).isEnabled(), true)
        assert.equal(await (await editorControl(page, '#reopen')).getAttribute('target'), '_blank')
        // 실패 종류마다 엔진과 이미 생성된 draft를 유지한다.
        for (const failure of ['network', 'session', 'server', 'missing-etag']) {
          await page.route(apiPattern('race.hwpx'), async route => {
            if (route.request().method() !== 'PUT') return route.continue()
            if (failure === 'network') return route.abort('failed')
            if (failure === 'missing-etag') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fileId: ids['race.hwpx'], name: 'race.hwpx', format: 'hwpx', size: 100, etag: '"new"', canRead: true, canUpdate: true }) })
            return route.fulfill({ status: failure === 'session' ? 401 : 500, contentType: 'application/json', body: JSON.stringify({ code: failure }) })
          })
          await (await editorControl(page, '#save')).click()
          await until(async () => !await (await editorControl(page, '#save')).isDisabled(), '실패 후 재시도 가능')
          assert.ok((await (await editorControl(page, '#save-status')).textContent()).includes('편집 내용을 유지'))
          await warning(true)
          assert.deepEqual((await drafts(page)).find(row => row.id === originalDraft.id), originalDraft)
          assert.equal(hash((await get('race.hwpx')).bytes), hash(winner))
          await page.unroute(apiPattern('race.hwpx'))
        }
        // 다운로드도 notifySaved를 호출하지 않는다.
        const copyPromise = page.waitForEvent('download')
        await (await editorControl(page, '#copy')).click()
        const conflictCopy = await copyPromise
        const copyPath = `artifacts/p3/conflict-${browserName}-${base.includes('subdir') ? 'subdir' : 'root'}.hwpx`
        await conflictCopy.saveAs(copyPath)
        assert.ok(text(readFileSync(copyPath)).includes(`P3_CONFLICT_${browserName}_`))
        assert.deepEqual((await drafts(page)).find(row => row.id === originalDraft.id), originalDraft)
        await warning(true)
        // Firefox의 프로토콜 Page.reload는 beforeunload를 우회할 수 있다.
        // 페이지의 실제 navigation 경로에서 경고가 발생하고 취소되는지 검사한다.
        const timeOrigin = await page.evaluate(() => performance.timeOrigin)
        const closeDialog = page.waitForEvent('dialog')
        await page.evaluate(() => { setTimeout(() => location.reload(), 0) })
        const dialog = await closeDialog
        assert.equal(dialog.type(), 'beforeunload')
        await dialog.dismiss()
        assert.equal(await page.evaluate(() => performance.timeOrigin), timeOrigin)
        assert.equal(await (await editorControl(page, '#copy')).isEnabled(), true, '종료 취소 후 편집 화면 유지')
        // 실제 만료: 쿠키를 제거한 뒤 서버가 거절한 응답도 dirty/draft를 유지해야 한다.
        await context.clearCookies()
        page.once('dialog', dialog => { console.error('예상하지 않은 세션 만료 자동 이탈'); void dialog.dismiss() })
        await (await editorControl(page, '#save')).click()
        await until(async () => !await (await editorControl(page, '#save')).isDisabled(), '세션 만료 후 UI 복구')
        await warning(true)
        assert.deepEqual((await drafts(page)).find(row => row.id === originalDraft.id), originalDraft)
        results.push({ base, browser: browserName, conflict: true, failures: ['network', 'session-401', 'server-500', 'missing-etag', 'expired-session'], draftRetained: true, closeCancelled: true })
        assert.deepEqual(external, [])
        assert.deepEqual(errors, [])
        assert.deepEqual(csp, [])
        assert.deepEqual(studioFailures, [])
        await page.screenshot({ path: `artifacts/p3/${browserName}-${base.includes('subdir') ? 'subdir' : 'root'}.png` })

        // 별도 사용자 세션에서 읽기전용 공유와 타인 파일을 확인한다.
        const readonly = await browser.newContext({ ignoreHTTPSErrors: true })
        try {
          const ro = await readonly.newPage()
          await ro.goto(`${base}/login`)
          await ro.locator('input[name="user"]').fill('p0-b')
          await ro.locator('input[name="password"]').fill(process.env.P0_USER_PASSWORD)
          await ro.locator('button[type="submit"]').click()
          await ro.waitForURL(url => !url.pathname.includes('/login'))
          await ro.goto(editorUrl('read.hwp'))
          await (await editorControl(ro, '#copy:enabled')).waitFor({ timeout: 120_000 })
          assert.equal(await (await editorControl(ro, '#save')).isDisabled(), true)
          assert.ok((await (await editorControl(ro, '#save-status')).textContent()).includes('열람 전용'))
          const requests = []
          ro.on('request', request => { if (request.method() === 'PUT') requests.push(request.url()) })
          await (await editorControl(ro, '#save')).evaluate(el => { el.disabled = false; el.click() })
          assert.deepEqual(requests, [])
          await ro.goto(editorUrl('private.hwpx'))
          await (await editorControl(ro, '#save-status')).filter({ hasText: '열기 실패' }).waitFor()
          assert.equal(await (await editorControl(ro, '#save')).isDisabled(), true)
          assert.equal(ro.frames().length, 1)
          results.push({ base, browser: browserName, readonlySaveBlocked: true, unauthorizedOpenBlocked: true, externalRequests: external.length, cspErrors: csp.length })
        } finally { await readonly.close() }
        console.log(`PASS: P3 ${browserName} ${base} 저장/재열기/충돌/실패/draft/종료/읽기전용`)
      } catch (error) {
        if (page) { console.error(await (await editorControl(page, '#save-status')).textContent().catch(() => '상태 없음')); await page.screenshot({ path: 'artifacts/p3/failure.png' }).catch(() => {}) }
        throw error
      } finally { await context.close(); await browser.close() }
    }
  }
  for (const [format, expected] of Object.entries(originals)) assert.equal(hash(readFileSync(`test_samples/public/p0-basic.${format}`)), expected)
} finally { writeFileSync('artifacts/p3/results.json', JSON.stringify(results, null, 2) + '\n') }
