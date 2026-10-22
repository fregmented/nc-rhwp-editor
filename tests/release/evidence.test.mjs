import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inputManifest, beginEvidence, verifyEvidence } from '../../tools/test-evidence.mjs'
test('이전 PASS·시험 후 소스/결과 변경·다른 빌드 재사용을 거절한다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rhwp-evidence-')), original = process.cwd()
  try {
    process.chdir(directory)
    for (const dir of ['appinfo','lib','templates','css','js','src','tools','tests','.github','licenses','artifacts']) mkdirSync(dir)
    for (const name of ['package.json','package-lock.json','composer.json','upstream.lock.json','tsconfig.json']) writeFileSync(name, '{}')
    writeFileSync('src/example.ts', 'original')
    const files = inputManifest(), build = id => writeFileSync('artifacts/tested-build.json', JSON.stringify({ buildId: id, files }))
    build('build-a')
    writeFileSync('artifacts/results.json', '[{"result":"PASS"}]')
    assert.throws(() => verifyEvidence('artifacts/results.json'))
    const finish = beginEvidence('artifacts/results.json'); finish()
    assert.equal(verifyEvidence('artifacts/results.json').buildId, 'build-a')
    writeFileSync('artifacts/results.json', '[]')
    assert.throws(() => verifyEvidence('artifacts/results.json'), /결과 변경/)
    writeFileSync('artifacts/results.json', '[{"result":"PASS"}]')
    writeFileSync('src/example.ts', 'changed')
    assert.throws(() => verifyEvidence('artifacts/results.json'), /소스\/실행 파일 변경/)
    assert.throws(() => beginEvidence('artifacts/results.json'), /다시 빌드/)
    writeFileSync('src/example.ts', 'original'); build('build-b')
    assert.throws(() => verifyEvidence('artifacts/results.json'), /빌드 ID/)
  } finally { process.chdir(original); rmSync(directory, { recursive: true, force: true }) }
})
