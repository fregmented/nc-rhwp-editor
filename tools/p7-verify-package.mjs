import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
const pkg = JSON.parse(readFileSync('artifacts/p6-package.json'))
const archive = `artifacts/${pkg.archive}`
const root = 'nc-rhwp-editor'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
for (const path of ['js/editor.js', 'js/files.js', 'templates/editor.php', 'templates/studio.php', 'appinfo/info.xml', 'lib/Service/DocumentService.php']) {
  const packed = execFileSync('tar', ['-xOf', archive, `${root}/${path}`], { maxBuffer: 16 * 1024 * 1024 })
  assert.equal(sha(packed), sha(readFileSync(path)), `최종 실행 산출물 불일치: ${path}`)
}
const source = execFileSync('tar', ['-xOf', archive, `${root}/SOURCE.tar.gz`], { maxBuffer: 64 * 1024 * 1024 })
const files = execFileSync('tar', ['-tzf', '-'], { input: source, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\n')
for (const path of ['compose.p7.yaml', 'src/drafts.ts', 'src/editor-modal.ts', 'tests/e2e/p7.mjs', 'tests/php/p7.php', 'tools/run-p7.ps1',
  'tools/document-structure.mjs', 'tools/hwp-hwpx-corpus.mjs', 'tests/e2e/hwp-hwpx.mjs', 'tests/frontend/document-structure.test.mjs', 'tools/run-hwp-hwpx.ps1', 'docs/hwp-hwpx.md']) {
  assert.ok(files.includes(`./${path}`), `P7 대응 소스 누락: ${path}`)
}
execFileSync(process.execPath, ['tools/p6/verify-notice-package.mjs', 'artifacts/p7-tested-runtime-manifest.sha256', 'artifacts/p7-notice-package.json'], { stdio: 'inherit' })
console.log('PASS: 최종 실행 코드·P7 대응 소스·고지·SBOM·전체 manifest·체크섬')
