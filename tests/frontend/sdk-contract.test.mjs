import test from 'node:test'
import assert from 'node:assert/strict'
import { RhwpEditor, createEditor } from '../../.upstream/build-source/npm/editor/index.js'

test('고정 SDK export는 원본 포맷 bytes를 반환하고 저장 완료를 알리지 않는다', async () => {
  const calls = []
  const editor = new RhwpEditor({}, {
    request: async (method, params) => {
      calls.push({ method, params })
      return new Uint8Array([1, 2, 3])
    },
  })
  assert.equal(typeof createEditor, 'function')
  assert.deepEqual(await editor.exportHwp(), new Uint8Array([1, 2, 3]))
  assert.deepEqual(await editor.exportHwpx(), new Uint8Array([1, 2, 3]))
  assert.deepEqual(calls.map(call => call.method), ['exportHwp', 'exportHwpx'])
})
