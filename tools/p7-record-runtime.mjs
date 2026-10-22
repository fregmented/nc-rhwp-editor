import { verifyEvidence } from './test-evidence.mjs'
for (const path of ['artifacts/p7/results.json','artifacts/p7/results-compat.json','artifacts/p7/keyboard.json','artifacts/hwp-hwpx/e2e.json','artifacts/hwp-hwpx/e2e-compat.json']) verifyEvidence(path)
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
for (const [path, count] of [['artifacts/p7/results.json', 4], ['artifacts/p7/results-compat.json', 4], ['artifacts/p7/keyboard.json', 4],
  ['artifacts/hwp-hwpx/e2e.json', 8], ['artifacts/hwp-hwpx/e2e-compat.json', 8]]) {
  const rows = JSON.parse(readFileSync(path))
  assert.equal(rows.length, count, `미완료 시험: ${path}`)
  assert.ok(rows.every(row => row.result === 'PASS'), `실패한 시험: ${path}`)
}
const rows = []
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) walk(path)
    else rows.push(`${createHash('sha256').update(readFileSync(path)).digest('hex')}  ${path}`)
  }
}
for (const dir of ['appinfo', 'lib', 'templates', 'css', 'js']) walk(dir)
writeFileSync('artifacts/p7-tested-runtime-manifest.sha256', rows.sort().join('\n') + '\n')
console.log(`PASS: P7 기능 8조합·키보드 4조합·HWP→HWPX 16건 완료, 실행 파일 ${rows.length}개 SHA-256 기준 기록`)
