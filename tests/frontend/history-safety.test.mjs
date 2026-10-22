import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import config from '../../tools/vite-studio.mjs'
test('자체 호스팅 이력 저장·조회는 메모리/IndexedDB 폴백 전 차단한다', async () => {
  const path = '/src/history/idb-store.ts'
  const transformed = config.plugins[0].transform(readFileSync(`.upstream/build-source/rhwp-studio${path}`, 'utf8'), path)
  const js = stripTypeScriptTypes(transformed, { mode: 'strip' })
  const store = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
  assert.deepEqual(await store.getHistoryPayload('legacy-account-a'), null)
  await assert.rejects(store.listHistoryMeta(), /Nextcloud/)
  await assert.rejects(store.saveHistoryIrSnapshot('secret', 'a.hwp', {}), /Nextcloud/)
  await assert.rejects(store.clearHistory(), /Nextcloud/)
})
test('이력 메뉴·단축키가 사용하는 명령 등록을 제거한다', () => {
  const path = '/src/command/commands/edit.ts'
  const transformed = config.plugins[0].transform(readFileSync(`.upstream/build-source/rhwp-studio${path}`, 'utf8'), path)
  assert.match(transformed, /editCommands.splice\(historyIndex, 1\)/)
  const html = config.plugins[0].transformIndexHtml.handler(readFileSync('.upstream/build-source/rhwp-studio/index.html', 'utf8'))
  assert.ok(!html.includes('data-cmd="edit:document-history"'))
})
