import { chromium, firefox } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'

const mode = process.argv[2] ?? 'normal'
const state = JSON.parse(readFileSync('artifacts/p2-state.json', 'utf8').replace(/^\uFEFF/, ''))
const results = []
mkdirSync('artifacts/p2', { recursive: true })
const fixtures = Object.fromEntries(['hwp', 'hwpx'].map(format => [format, readFileSync(`test_samples/public/p0-basic.${format}`)]))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const originals = Object.fromEntries(Object.entries(fixtures).map(([format, bytes]) => [format, hash(bytes)]))
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
function edited(format, marker) {
  const doc = new HwpDocument(fixtures[format])
  try { doc.insertText(0, 0, 0, marker); return Buffer.from(format === 'hwp' ? doc.exportHwp() : doc.exportHwpx()) }
  finally { doc.free() }
}
try {
  for (const base of ['https://nextcloud', 'https://nextcloud-subdir/nextcloud']) {
    const ids = state[base.includes('subdir') ? 'subdir' : 'root']
    for (const [engineName, engine] of Object.entries({ chromium, firefox })) {
      const browser = await engine.launch()
      const contexts = []
      try {
        async function login(uid) {
          const context = await browser.newContext({ ignoreHTTPSErrors: true })
          contexts.push(context)
          const page = await context.newPage()
          await page.goto(`${base}/login`)
          await page.locator('input[name="user"]').fill(uid)
          await page.locator('input[name="password"]').fill(process.env.P0_USER_PASSWORD)
          await page.locator('button[type="submit"]').click()
          await page.waitForURL(url => !url.pathname.includes('/login'))
          const token = await page.locator('head').getAttribute('data-requesttoken')
          assert.ok(token)
          return { context, token, page }
        }
        const a = await login('p0-a'), b = await login('p0-b')
        const url = (name, part = 'meta') => `${base}/index.php/apps/nc-rhwp-editor/api/files/${ids[name]}/${part}`
        async function call(user, name, part = 'meta', method = 'GET', data, match, csrf = user.token) {
          const headers = { Accept: 'application/json', 'Content-Type': 'application/octet-stream' }
          if (csrf !== null) headers.requesttoken = csrf
          if (match !== undefined) headers['If-Match'] = match
          return user.context.request.fetch(url(name, part), { method, headers, data })
        }
        async function status(response, expected) {
          assert.equal(response.status(), expected, `HTTP ${expected}: ${response.status()} ${await response.text()}`)
          if (expected !== 200 && expected !== 403) {
            assert.ok((await response.text()).length > 0, `오류 본문 누락 ${response.url()} ${JSON.stringify(response.headers())}`)
            assert.ok((await response.json()).code)
          }
          return response
        }
        async function meta(user, name) { return (await status(await call(user, name), 200)).json() }
        if (mode === 'mutated') {
          for (const [user, name] of [[b, 'read.hwp'], [a, 'delete.hwpx']]) {
            await status(await call(user, name), 404)
            await status(await call(user, name, 'content'), 404)
            await status(await call(user, name, 'content', 'PUT', fixtures.hwpx, '"old"'), 404)
          }
          assert.equal((await meta(a, 'move.hwp')).name, 'moved.hwp')
          results.push({ base, browser: engineName, mode, passed: true }); continue
        }
        const anonymous = await browser.newContext({ ignoreHTTPSErrors: true })
        contexts.push(anonymous)
        const denied = await anonymous.request.get(url('owner.hwp'), { headers: { Accept: 'application/json' }, maxRedirects: 0 })
        assert.ok([401, 403, 303].includes(denied.status()), `미인증 차단 ${denied.status()}`)
        for (const name of ['private.hwpx', 'owner.hwp', 'folder']) await status(await call(b, name), 404)
        await status(await call(a, 'wrong.txt'), 415)
        await status(await call(a, 'invalid.hwp'), 422)
        const ro = await meta(b, 'read.hwp')
        assert.equal(ro.canUpdate, false)
        await status(await call(b, 'read.hwp', 'content', 'PUT', fixtures.hwp, ro.etag), 403)
        const protectedMeta = await meta(a, 'protected.hwp')
        assert.equal(protectedMeta.canUpdate, false)
        await status(await call(a, 'protected.hwp', 'content', 'PUT', fixtures.hwp, protectedMeta.etag), 422)
        for (const [name, format, user] of [['owner.hwp', 'hwp', a], ['update.hwpx', 'hwpx', b]]) {
          let current = await meta(user, name)
          assert.equal(current.canUpdate, true)
          const response = await status(await call(user, name, 'content'), 200)
          assert.equal(response.headers().etag, current.etag)
          assert.equal(response.headers()['cache-control'], 'no-store')
          assert.equal(response.headers()['x-content-type-options'], 'nosniff')
          const before = await response.body()
          const marker = `P2_${engineName}_${format}_`
          const bytes = edited(format, marker)
          for (const csrf of [null, 'invalid']) {
            for (const [part, method] of [['content', 'PUT'], ['meta', 'GET'], ['content', 'GET']]) {
              const deniedCsrf = await call(user, name, part, method, method === 'PUT' ? bytes : undefined, current.etag, csrf)
              assert.equal(deniedCsrf.status(), 412)
              assert.equal((await deniedCsrf.json()).message, 'CSRF check failed')
            }
          }
          await status(await call(user, name, 'content', 'PUT', bytes), 428)
          for (const match of ['"stale"', '*', `W/${current.etag}`, `${current.etag}, "other"`]) await status(await call(user, name, 'content', 'PUT', bytes, match), 412)
          await status(await call(user, name, 'content', 'PUT', Buffer.from('invalid'), current.etag), 422)
          await status(await call(user, name, 'content', 'PUT', fixtures[format === 'hwp' ? 'hwpx' : 'hwp'], current.etag), 422)
          await status(await call(user, name, 'content', 'PUT', Buffer.alloc(0), current.etag), 422)
          assert.equal(hash(await (await call(user, name, 'content')).body()), hash(before), '거절된 쓰기는 원본 보존')
          const saved = await status(await call(user, name, 'content', 'PUT', bytes, current.etag), 200)
          const next = await saved.json()
          assert.equal(saved.headers().etag, next.etag)
          assert.notEqual(next.etag, current.etag)
          await status(await call(user, name, 'content', 'PUT', before, current.etag), 412)
          assert.equal(hash(await (await call(user, name, 'content')).body()), hash(bytes))
          const doc = new HwpDocument(await (await call(user, name, 'content')).body())
          try { assert.ok(doc.getTextFileUnicode().includes(marker)) } finally { doc.free() }
          // 다음 브라우저에서도 동일한 독립 사본으로 시작한다.
          await status(await call(user, name, 'content', 'PUT', fixtures[format], next.etag), 200)
        }
        const race = await meta(a, 'race.hwpx')
        const racers = [edited('hwpx', 'P2_RACE_A_'), edited('hwpx', 'P2_RACE_B_')]
        const raceResponses = await Promise.all([call(a, 'race.hwpx', 'content', 'PUT', racers[0], race.etag), call(b, 'race.hwpx', 'content', 'PUT', racers[1], race.etag)])
        const codes = raceResponses.map(r => r.status())
        assert.equal(codes.filter(code => code === 200).length, 1, `경쟁 결과 ${codes}`)
        assert.ok(codes.every(code => [200, 412, 423].includes(code)))
        const winner = codes.indexOf(200)
        assert.equal(hash(await (await call(a, 'race.hwpx', 'content')).body()), hash(racers[winner]))
        await status(await call(a, 'race.hwpx', 'content', 'PUT', fixtures.hwpx, race.etag), 412)
        // 제한 초과는 body 전체를 메모리에 적재하기 전에 거절한다.
        await status(await call(a, 'race.hwpx', 'content', 'PUT', Buffer.alloc(16777217), (await meta(a, 'race.hwpx')).etag), 413)
        await a.context.request.get(`${base}/index.php/logout?requesttoken=${encodeURIComponent(a.token)}`)
        const loggedOut = await call(a, 'owner.hwp')
        assert.ok([401, 403, 303].includes(loggedOut.status()), `로그아웃 차단 ${loggedOut.status()}`)
        results.push({ base, browser: engineName, mode, race: codes, anonymous: denied.status(), logout: loggedOut.status(), passed: true })
        console.log(`PASS: ${engineName} ${base} 인증/CSRF/ACL/형식/ETag/크기/경쟁 저장`)
      } finally { for (const context of contexts) await context.close(); await browser.close() }
    }
  }
  for (const [format, expected] of Object.entries(originals)) assert.equal(hash(readFileSync(`test_samples/public/p0-basic.${format}`)), expected)
} finally { writeFileSync(`artifacts/p2/${mode}.json`, JSON.stringify(results, null, 2) + '\n') }
