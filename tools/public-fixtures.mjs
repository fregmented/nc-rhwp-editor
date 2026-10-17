import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import init, { HwpDocument } from '../.upstream/build-source/pkg/rhwp.js'

await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
const directory = 'test_samples/public'
mkdirSync(directory, { recursive: true })
const marker = 'Nextcloud RHWP P0 synthetic fixture 2026'
const document = HwpDocument.createEmpty()
document.createBlankDocument()
document.insertText(0, 0, 0, marker)
const manifest = []
try {
  for (const format of ['hwp', 'hwpx']) {
    const bytes = format === 'hwp' ? document.exportHwp() : document.exportHwpx()
    const reloaded = new HwpDocument(bytes)
    try {
      assert.ok(reloaded.getTextFileUnicode().includes(marker), `${format}: 텍스트 재로드`)
      const name = `p0-basic.${format}`
      writeFileSync(`${directory}/${name}`, bytes)
      manifest.push({ name, format, bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        source: 'tools/public-fixtures.mjs + RHWP MIT blank template',
        license: 'CC0-1.0 (생성 텍스트), MIT (RHWP 템플릿)',
        features: ['일반 텍스트', '단일 섹션'], selfReload: 'PASS',
        hancomCompatibility: 'NOT RUN', visualRoundtrip: 'NOT RUN' })
    } finally { reloaded.free() }
  }
} finally { document.free() }
writeFileSync(`${directory}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n')
console.log('공개 fixture HWP/HWPX 2개 생성 및 텍스트 자기 재로드 PASS (무손실 보증 아님)')
