import { verifyEvidence } from './test-evidence.mjs'
for (const path of ['artifacts/p7-fonts/results.json','artifacts/p7-output/results.json','artifacts/editor-menu/root/results.json']) verifyEvidence(path)
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
for (const path of ['artifacts/p7-fonts/results.json', 'artifacts/p7-output/results.json']) {
  const rows = JSON.parse(readFileSync(path))
  assert.equal(rows.length, 8, `미완료 시험: ${path}`)
  assert.equal(new Set(rows.map(row => `${row.base}:${row.browser}:${row.format}`)).size, 8)
  assert.ok(rows.every(row => row.result === 'PASS'))
  if (path.includes('p7-fonts/')) assert.ok(rows.every(row => Array.isArray(row.imported) && row.imported.length === 2), 'TTF·OTF 모두 검증해야 합니다.')
}
const menus = JSON.parse(readFileSync('artifacts/editor-menu/root/results.json'))
assert.equal(menus.length, 2)
assert.ok(menus.every(row => row.result === 'PASS'))
const rows = []
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) walk(path)
    else rows.push(`${createHash('sha256').update(readFileSync(path)).digest('hex')}  ${path}`)
  }
}
for (const dir of ['appinfo', 'lib', 'templates', 'css', 'js']) walk(dir)
writeFileSync('artifacts/p7-fonts-tested-runtime-manifest.sha256', rows.sort().join('\n') + '\n')
console.log(`PASS: P7-09 로컬 글꼴 8조합·출력 회귀 8조합, 실행 파일 ${rows.length}개 SHA-256 기록.`)
