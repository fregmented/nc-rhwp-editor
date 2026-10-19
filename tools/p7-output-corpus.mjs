import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import init, { HwpDocument } from '../.upstream/build-source/pkg/rhwp.js'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
for (const format of ['hwp', 'hwpx']) {
  const doc = new HwpDocument(readFileSync(`test_samples/public/p0-basic.${format}`))
  try {
    doc.insertText(0, 0, 0, '한글 출력 ')
    const bytes = format === 'hwp' ? doc.exportHwp() : doc.exportHwpx()
    const check = new HwpDocument(bytes)
    try { assert.ok(check.getTextFileUnicode().includes('한글 출력')) } finally { check.free() }
    writeFileSync(`test_samples/public/output-basic.${format}`, bytes)
  } finally { doc.free() }
}
console.log('PASS: 기본 공개 fixture에서 한글 출력용 HWP/HWPX 별도 복사본 생성·재열기. 원본 fixture 유지, CC0 텍스트/MIT 템플릿.')
