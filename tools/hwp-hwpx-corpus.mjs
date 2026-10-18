import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import init, { HwpDocument } from '../.upstream/build-source/pkg/rhwp.js'
import { assertStructurePreserved } from './document-structure.mjs'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const paths = ['test_samples/public/p0-basic.hwp',
  ...readdirSync('test_samples/public/p5').filter(name => name.endsWith('.hwp')).map(name => `test_samples/public/p5/${name}`)]
if (process.argv.includes('--private')) paths.push(...readdirSync('test_samples').filter(name => name.endsWith('.hwp')).map(name => `test_samples/${name}`))
const results = []
for (const [index, path] of paths.entries()) {
  const bytes = readFileSync(path)
  const result = { sample: path.startsWith('test_samples/public/') ? path : `private-hwp-${index}`, sha256: createHash('sha256').update(bytes).digest('hex') }
  let doc, artifact, loaded
  try {
    doc = new HwpDocument(bytes)
    artifact = doc.exportHwpxWithReport()
    const output = artifact.takeBytes(), report = JSON.parse(artifact.contentLoss())
    result.lossCount = report.count
    loaded = new HwpDocument(output)
    assertStructurePreserved(doc, loaded)
    if (report.count !== 0) throw new Error(`내용 손실 보고 ${report.count}건`)
    result.result = 'PASS'
    result.bytes = output.length
  } catch (error) {
    result.result = 'BLOCKED'
    // 비공개 문서의 예외 상세에는 내용이 포함될 수 있어 고정 문구로 대체한다.
    result.reason = path.startsWith('test_samples/public/') ? String(error?.message ?? error) : '지원하지 않는 개체·손실 보고 또는 구조 검사 실패'
  } finally { loaded?.free(); artifact?.free(); doc?.free() }
  results.push(result)
}
mkdirSync('artifacts/hwp-hwpx', { recursive: true })
writeFileSync('artifacts/hwp-hwpx/corpus.json', JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
for (const row of results.filter(row => row.sample.startsWith('test_samples/public/'))) {
  const expected = row.sample.endsWith('/password.hwp') ? 'BLOCKED' : 'PASS'
  if (row.result !== expected) throw new Error(`HWP→HWPX 코퍼스 회귀: ${row.sample} ${row.result} (예상 ${expected})`)
}
