import { verifyEvidence } from './test-evidence.mjs'
verifyEvidence('artifacts/p7-output/results.json')
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const runs = JSON.parse(readFileSync('artifacts/p7-output/results.json'))
const results = [...new Map(runs.map(row => [`${row.base}:${row.browser}:${row.format}`, row])).values()]
assert.equal(results.length, 8, '출력 시험 8조합 미완료')
assert.equal(new Set(results.map(row => `${row.base}:${row.browser}:${row.format}`)).size, 8)
assert.ok(results.every(row => row.result === 'PASS'))
const rows = []
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) walk(path)
    else rows.push(`${createHash('sha256').update(readFileSync(path)).digest('hex')}  ${path}`)
  }
}
for (const dir of ['appinfo', 'lib', 'templates', 'css', 'js']) walk(dir)
writeFileSync('artifacts/p7-output-tested-runtime-manifest.sha256', rows.sort().join('\n') + '\n')
console.log(`PASS: P7-06~08 NC35 출력 8조합, 실행 파일 ${rows.length}개 SHA-256 기록. NC33/34 출력은 미검증.`)
