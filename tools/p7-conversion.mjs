import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import init, { HwpDocument } from '../.upstream/build-source/pkg/rhwp.js'
import { assertStructurePreserved } from './document-structure.mjs'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const results = []
for (const from of ['hwp', 'hwpx']) {
  const doc = new HwpDocument(readFileSync(`test_samples/public/p0-basic.${from}`))
  const to = from === 'hwp' ? 'hwpx' : 'hwp'
  let artifact, reloaded
  try {
    artifact = to === 'hwp' ? doc.exportHwpWithReport() : doc.exportHwpxWithReport()
    const bytes = artifact.takeBytes()
    const report = JSON.parse(artifact.contentLoss())
    reloaded = new HwpDocument(bytes)
    assertStructurePreserved(doc, reloaded)
    if (report.count) throw new Error(`손실 ${report.count}건`)
    results.push({ from, to, result: 'PASS', bytes: bytes.length })
  } catch (error) { results.push({ from, to, result: 'BLOCKED', reason: error.message }) }
  finally { reloaded?.free(); artifact?.free(); doc.free() }
}
mkdirSync('artifacts/p7', { recursive: true })
writeFileSync('artifacts/p7/conversion.json', JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
