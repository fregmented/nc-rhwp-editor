import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkedExport, UnsafeExportError } from '../../build/types/src/adapters/save-safety.js'

const good = format => ({ bytes: new Uint8Array([1]), contentLoss: { schemaVersion: 1, outputFormat: format, count: 0, losses: [] }, verification: { recovered: true, bytesLen: 1, pageCountBefore: 1, pageCountAfter: 1 } })
test('HWP/HWPX 정상 보고서만 바이트 반환', () => {
  for (const format of ['hwp', 'hwpx']) assert.deepEqual(checkedExport(good(format), format), new Uint8Array([1]))
})
for (const [label, mutate] of Object.entries({
  '보고서 누락': a => { delete a.contentLoss },
  '알 수 없는 스키마': a => { a.contentLoss.schemaVersion = 2 },
  '형식 불일치': a => { a.contentLoss.outputFormat = 'hwpx' },
  '실제 손실': a => { a.contentLoss.count = 1; a.contentLoss.losses = [{}] },
  '거짓 빈 보고서': a => { a.contentLoss.losses = [{}] },
  '음수 count': a => { a.contentLoss.count = -1 },
  '빈 바이트': a => { a.bytes = new Uint8Array() },
  '잘못된 바이트 타입': a => { a.bytes = new DataView(new ArrayBuffer(1)) },
  '검증 누락': a => { delete a.verification },
  '재로드 실패': a => { a.verification.recovered = false },
  '페이지 감소': a => { a.verification.pageCountAfter = 0 },
})) test(`${label}: 원본 저장 차단`, () => {
  const artifact = good('hwp'); mutate(artifact)
  assert.throws(() => checkedExport(artifact, 'hwp'), UnsafeExportError)
})
