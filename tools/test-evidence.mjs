import { createHash, randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export function inputManifest() {
  const files = {}
  function walk(path) {
    for (const entry of readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const name = `${path}/${entry.name}`
      if (entry.name === 'node_modules') continue
      if (entry.isDirectory()) walk(name)
      else if (entry.isFile()) files[name] = sha(readFileSync(name))
      else throw new Error(`시험 입력의 링크/특수 파일: ${name}`)
    }
  }
  for (const dir of ['appinfo', 'lib', 'templates', 'css', 'js', 'src', 'tools', 'tests', '.github', 'licenses']) walk(dir)
  for (const path of ['package.json', 'package-lock.json', 'composer.json', 'upstream.lock.json', 'tsconfig.json']) files[path] = sha(readFileSync(path))
  return files
}
const buildPath = 'artifacts/tested-build.json'
export function beginEvidence(resultPath) {
  if (process.env.FONT_RESUME || process.env.OUTPUT_RESUME) throw new Error('검증 증거는 이전 PASS를 재사용할 수 없습니다.')
  const build = JSON.parse(readFileSync(buildPath))
  const files = inputManifest()
  assert.deepEqual(files, build.files, '빌드 이후 소스/실행 파일 변경: 다시 빌드하세요.')
  rmSync(`${resultPath}.evidence.json`, { force: true })
  const runId = randomUUID(), startedAt = new Date().toISOString()
  return () => {
    assert.deepEqual(inputManifest(), files, '시험 도중 입력 파일 변경')
    writeFileSync(`${resultPath}.evidence.json`, JSON.stringify({ version: 1, runId, buildId: build.buildId,
      startedAt, completedAt: new Date().toISOString(), resultSha256: sha(readFileSync(resultPath)), files }, null, 2) + '\n')
  }
}
export function verifyEvidence(resultPath) {
  const evidence = JSON.parse(readFileSync(`${resultPath}.evidence.json`))
  const build = JSON.parse(readFileSync(buildPath))
  assert.equal(evidence.version, 1)
  assert.equal(evidence.buildId, build.buildId, `시험 빌드 ID 불일치: ${resultPath}`)
  assert.equal(evidence.resultSha256, sha(readFileSync(resultPath)), `시험 결과 변경: ${resultPath}`)
  assert.deepEqual(evidence.files, inputManifest(), `시험 후 소스/실행 파일 변경: ${resultPath}`)
  return evidence
}
export function verifyReleaseEvidence() {
  const paths = ['artifacts/p7/results.json', 'artifacts/p7/results-compat.json', 'artifacts/p7/keyboard.json',
    'artifacts/hwp-hwpx/e2e.json', 'artifacts/hwp-hwpx/e2e-compat.json',
    'artifacts/p7-output/results.json', 'artifacts/p7-fonts/results.json', 'artifacts/editor-menu/root/results.json',
    'artifacts/review-fixes/fonts/results.json', 'artifacts/review-fixes/history.json']
  const counts = [4, 4, 4, 8, 8, 8, 8, 2, 32, 2]
  for (let i = 0; i < paths.length; i++) {
    verifyEvidence(paths[i])
    const rows = JSON.parse(readFileSync(paths[i]))
    assert.equal(rows.length, counts[i], `미완료 시험: ${paths[i]}`)
    assert.ok(rows.every(row => row.result === 'PASS'), `실패 시험: ${paths[i]}`)
    const key = row => paths[i].includes('review-fixes/fonts') ? `${row.weight}:${row.italicFace}:${row.bold}:${row.italic}`
      : paths[i].includes('review-fixes/history') ? row.user
      : paths[i].includes('hwp-hwpx/') ? `${row.base}:${row.browser}:${row.sample}`
      : paths[i].includes('p7/results') ? `${row.version}:${row.browser}`
        : `${row.base}:${row.browser}:${row.format ?? ''}`
    assert.equal(new Set(rows.map(key)).size, counts[i], `중복된 시험 조합: ${paths[i]}`)
  }
  return JSON.parse(readFileSync(buildPath)).buildId
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'verify') console.log('PASS:', verifyReleaseEvidence())
  else throw new Error('빌드는 tools/build-reviewed.mjs, 시험 검증은 verify를 사용하세요.')
}
