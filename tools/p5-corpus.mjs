import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import init, { HwpDocument } from '../.upstream/build-source/pkg/rhwp.js'
import { assertStructurePreserved } from './document-structure.mjs'
import { unzipFixture, zipFixture } from './fixture-zip.mjs'
import { createHash } from 'node:crypto'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })
mkdirSync('test_samples/public/p5', { recursive: true })
mkdirSync('artifacts/p5', { recursive: true })
const json = value => JSON.parse(value)
const sections = unzipFixture(readFileSync('test_samples/public/p0-basic.hwpx'))
sections.set('Contents/header.xml', Buffer.from(sections.get('Contents/header.xml').toString().replace('secCnt="1"', 'secCnt="2"')))
sections.set('Contents/section1.xml', Buffer.from(sections.get('Contents/section0.xml').toString().replace('Nextcloud RHWP P0 synthetic fixture 2026', 'P5_SECOND_SECTION')))
sections.set('Contents/content.hpf', Buffer.from(sections.get('Contents/content.hpf').toString().replace('</opf:manifest>', '<opf:item id="section1" href="Contents/section1.xml" media-type="application/xml"/></opf:manifest>').replace('</opf:spine>', '<opf:itemref idref="section1" linear="yes"/></opf:spine>')))
writeFileSync('test_samples/public/p5/multi-section.hwpx', zipFixture(sections))
const metadata = unzipFixture(readFileSync('test_samples/public/p0-basic.hwpx'))
metadata.set('Contents/content.hpf', Buffer.from(metadata.get('Contents/content.hpf').toString().replace('<opf:title/>', '<opf:title>P5_DOCUMENT_TITLE</opf:title>')))
writeFileSync('test_samples/public/p5/metadata.hwpx', zipFixture(metadata))
const cases = {
  table(d) {
    const result = json(d.createTable(0, 0, 0, 2, 2))
    const c = result.controlIdx
    const p = result.paraIdx
    d.insertTextInCell(0, p, c, 0, 0, 0, 'P5_CELL')
    return x => [json(x.getTableProperties(0, p, c)), x.getTextInCell(0, p, c, 0, 0, 0, 7)]
  },
  equation(d) {
    const c = json(d.insertEquation(0, 0, 0, 'a over b', 1000, 0)).controlIdx
    return x => json(x.getEquationProperties(0, 0, c, -1, 0))
  },
  headerFooter(d) {
    for (const header of [true, false]) {
      d.createHeaderFooter(0, header, 0)
      d.insertTextInHeaderFooter(0, header, 0, 0, 0, header ? 'P5_HEADER' : 'P5_FOOTER')
    }
    return x => [json(x.getHeaderFooter(0, true, 0)), json(x.getHeaderFooter(0, false, 0))]
  },
  footnote(d) {
    const result = json(d.insertFootnote(0, 0, 0))
    const c = result.controlIdx
    d.insertTextInFootnote(0, 0, c, 0, 0, 'P5_NOTE')
    return x => json(x.getFootnoteInfo(0, 0, c))
  },
  sections(d) {
    return x => Array.from({ length: x.getSectionCount() }, (_, s) => json(x.getSectionDef(s)))
  },
  font(d) {
    d.applyCharFormat(0, 0, 0, 2, JSON.stringify({ bold: true, fontSize: 1600 }))
    return x => [json(x.getDocumentInfo()).fontsUsed, json(x.getCharPropertiesAt(0, 0, 0))]
  },
  image(d) {
    const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP9sAAAAASUVORK5CYII=', 'base64'))
    const c = json(d.insertPicture(0, 0, 0, '[]', png, 1000, 1000, 1, 1, 'png', 'P5_IMAGE')).controlIdx
    return x => json(x.getPictureProperties(0, 0, c))
  },
}
const results = []
const protectedDoc = new HwpDocument(readFileSync('test_samples/public/p0-basic.hwp'))
try {
  for (const format of ['hwp', 'hwpx']) {
    const bytes = format === 'hwp' ? protectedDoc.exportHwpWithPassword('p5-fixture') : protectedDoc.exportHwpxWithPassword('p5-fixture')
    writeFileSync(`test_samples/public/p5/password.${format}`, bytes)
    assert.throws(() => new HwpDocument(bytes), '암호 없이 열기 거절')
    const opened = HwpDocument.openWithPassword(bytes, 'p5-fixture')
    try { assert.ok(opened.getTextFileUnicode().includes('synthetic fixture')) } finally { opened.free() }
  }
} finally { protectedDoc.free() }
for (const [name, prepare] of Object.entries(cases)) {
  const d = new HwpDocument(readFileSync(name === 'sections' ? 'test_samples/public/p5/multi-section.hwpx' : 'test_samples/public/p0-basic.hwp'))
  try {
    const snapshot = prepare(d)
    const before = snapshot(d)
    if (name === 'sections') assert.equal(d.getSectionCount(), 2)
    for (const format of ['hwp', 'hwpx']) {
      let artifact, loaded
      try {
        artifact = format === 'hwp' ? d.exportHwpWithReport() : d.exportHwpxWithReport()
        const bytes = artifact.takeBytes()
        const report = json(artifact.contentLoss())
        writeFileSync(`test_samples/public/p5/${name}.${format}`, bytes)
        loaded = new HwpDocument(bytes)
        const after = snapshot(loaded)
        let preserved = true
        try { assert.deepEqual(after, before) } catch { preserved = false }
        let blocked = report.count > 0
        try { assertStructurePreserved(d, loaded) } catch { blocked = true }
        results.push({ name, format, contentLoss: report, preserved, blocked, before, after })
        console.log(name, format, 'loss', report.count, 'preserved', preserved)
      } finally { loaded?.free(); artifact?.free() }
    }
  } finally { d.free() }
}
writeFileSync('artifacts/p5/corpus.json', JSON.stringify(results, null, 2) + '\n')
writeFileSync('test_samples/public/p5/manifest.json', JSON.stringify({
  source: 'tools/p5-corpus.mjs + 공개 P0 합성 문서', license: 'CC0-1.0 (생성 내용), MIT (RHWP 템플릿)',
  password: 'p5-fixture (공개 합성 시험 전용)',
  cases: results.map(({ name, format, preserved, blocked }) => ({ name, format, preserved, blocked,
    sha256: createHash('sha256').update(readFileSync(`test_samples/public/p5/${name}.${format}`)).digest('hex') })),
  extra: ['multi-section.hwpx', 'metadata.hwpx', 'password.hwp', 'password.hwpx'],
  limitations: '한컴 외관 비교·복잡한 실문서 무손실 보증 아님. preserved는 개체별 정의 지표만 의미하며 blocked가 최종 저장 정책이다.',
}, null, 2) + '\n')
assert.ok(results.every(r => r.preserved || r.blocked), '보고되지 않은 구조 손실 저장 차단')
