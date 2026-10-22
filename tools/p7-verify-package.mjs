import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { verifyReleaseEvidence } from './test-evidence.mjs'
const buildId = verifyReleaseEvidence()
const pkg = JSON.parse(readFileSync('artifacts/p6-package.json'))
const archive = `artifacts/${pkg.archive}`
const root = 'nc-rhwp-editor'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const status = JSON.parse(execFileSync('tar', ['-xOf', archive, `${root}/RELEASE-STATUS.json`]))
assert.equal(status.provisional, false, '시험 전 설치용 후보는 최종 후보가 아닙니다.')
assert.equal(status.testedBuildId, buildId)
for (const path of ['js/editor.js', 'js/files.js', 'templates/editor.php', 'templates/studio.php', 'templates/print.php', 'appinfo/routes.php', 'appinfo/info.xml', 'lib/Controller/StudioController.php', 'lib/Service/DocumentService.php']) {
  const packed = execFileSync('tar', ['-xOf', archive, `${root}/${path}`], { maxBuffer: 16 * 1024 * 1024 })
  assert.equal(sha(packed), sha(readFileSync(path)), `최종 실행 산출물 불일치: ${path}`)
}
const source = execFileSync('tar', ['-xOf', archive, `${root}/SOURCE.tar.gz`], { maxBuffer: 64 * 1024 * 1024 })
const files = execFileSync('tar', ['-tzf', '-'], { input: source, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\n')
for (const path of ['compose.p7.yaml', 'src/drafts.ts', 'src/editor-modal.ts', 'tests/e2e/p7.mjs', 'tests/php/p7.php', 'tools/run-p7.ps1',
  'tools/document-structure.mjs', 'tools/hwp-hwpx-corpus.mjs', 'tests/e2e/hwp-hwpx.mjs', 'tests/frontend/document-structure.test.mjs', 'tools/run-hwp-hwpx.ps1', 'docs/hwp-hwpx.md',
  'tests/e2e/p7-output.mjs', 'tests/e2e/p7-print-shell.mjs', 'tools/run-p7-output.ps1', 'tools/p7-output-corpus.mjs', 'tools/p7-output-record-runtime.mjs', 'docs/P7-output-report.md',
  'tools/studio-fonts.mjs', 'tests/e2e/p7-fonts.mjs', 'tests/e2e/fixture-session.mjs', 'tools/run-p7-fonts.ps1', 'tools/p7-fonts-record-runtime.mjs', 'docs/P7-fonts-report.md']) {
  assert.ok(files.includes(`./${path}`), `P7 대응 소스 누락: ${path}`)
}
execFileSync(process.execPath, ['tools/p6/verify-notice-package.mjs', process.argv[2] ?? 'artifacts/p7-tested-runtime-manifest.sha256', 'artifacts/p7-notice-package.json'], { stdio: 'inherit' })
console.log('PASS: 최종 실행 코드·P7 대응 소스·고지·SBOM·전체 manifest·체크섬')
