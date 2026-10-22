import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import init, { HwpDocument } from '../../.upstream/build-source/pkg/rhwp.js'
import { assertStructurePreserved } from '../../tools/document-structure.mjs'
await init({ module_or_path: readFileSync('.upstream/build-source/pkg/rhwp_bg.wasm') })

function withProperties(doc, modify) {
  return new Proxy(doc, { get(target, key) {
    if (key === 'getCharPropertiesAt') return (...args) => {
      const props = JSON.parse(target.getCharPropertiesAt(...args))
      modify(props)
      return JSON.stringify(props)
    }
    const value = target[key]
    return typeof value === 'function' ? value.bind(target) : value
  } })
}

test('실제 HWP→HWPX: 채우기 없는 글자의 비활성 무늬 기본값 차이는 손실이 아니다', () => {
  const doc = new HwpDocument(readFileSync('test_samples/public/p0-basic.hwp'))
  const artifact = doc.exportHwpxWithReport()
  const reloaded = new HwpDocument(artifact.takeBytes())
  try {
    assert.equal(JSON.parse(artifact.contentLoss()).count, 0)
    const before = JSON.parse(doc.getCharPropertiesAt(0, 0, 0))
    const after = JSON.parse(reloaded.getCharPropertiesAt(0, 0, 0))
    assert.equal(before.fillType, 'none')
    assert.equal(after.fillType, 'none')
    assert.notEqual(before.patternType, after.patternType)
    assert.notEqual(before.patternColor, after.patternColor)
    assertStructurePreserved(doc, reloaded)
  } finally { reloaded.free(); artifact.free(); doc.free() }
})

for (const [name, modify] of Object.entries({
  '실제 배경 추가': props => { props.fillType = 'solid'; props.fillColor = '#ff0000' },
  '글자 색 손실': props => { props.textColor = '#ff0000' },
  '굵기 손실': props => { props.bold = !props.bold },
  '글꼴 손실': props => { props.fontFamily = '다른 글꼴' },
  '모순된 활성 무늬': props => { props.patternType = 1 },
})) test(`${name}는 계속 차단한다`, () => {
  const doc = new HwpDocument(readFileSync('test_samples/public/p0-basic.hwp'))
  try { assert.throws(() => assertStructurePreserved(doc, withProperties(doc, modify)), /구조 또는 서식/) }
  finally { doc.free() }
})

test('활성 무늬의 색·종류 변경은 채우기 없음 보정에 포함하지 않는다', () => {
  const doc = new HwpDocument(readFileSync('test_samples/public/p0-basic.hwp'))
  const filled = withProperties(doc, p => { p.fillType = 'solid'; p.patternType = 3; p.patternColor = '#ff0000' })
  try {
    for (const modify of [p => { p.patternColor = '#0000ff' }, p => { p.patternType = 4 }, p => { p.fillType = 'none' }]) {
      assert.throws(() => assertStructurePreserved(filled, withProperties(filled, modify)), /구조 또는 서식/)
    }
  } finally { doc.free() }
})

for (const format of ['hwp', 'hwpx']) {
  for (const mods of [{ alignment: 'center' }, { marginLeft: 24, marginRight: 36 }, { lineSpacing: 240 }]) {
    test(`${format} 문단 서식 변경 차단 ${JSON.stringify(mods)}`, () => {
      const bytes = readFileSync(`test_samples/public/p0-basic.${format}`)
      const a = new HwpDocument(bytes), b = new HwpDocument(bytes)
      try {
        b.applyParaFormat(0, 0, JSON.stringify(mods))
        assert.throws(() => assertStructurePreserved(a, b), /구조 또는 서식/)
      } finally { a.free(); b.free() }
    })
  }
  test(`${format} 표 셀 문자·문단 서식 변경 차단`, () => {
    const bytes = readFileSync(`test_samples/public/p5/table.${format}`)
    const a = new HwpDocument(bytes), b = new HwpDocument(bytes), c = new HwpDocument(bytes)
    try {
      assertStructurePreserved(a, b)
      const t = JSON.parse(a.getControls()).find(c => c.ctrlId === 'tbl')
      const args = [0, t.para, t.controlIndex, 0, 0]
      b.applyCharFormatInCell(...args, 0, 2, JSON.stringify({ bold: true, textColor: 0xff0000 }))
      c.applyParaFormatInCell(...args, JSON.stringify({ alignment: 'center', lineSpacing: 240 }))
      assert.throws(() => assertStructurePreserved(a, b), /구조 또는 서식/)
      assert.throws(() => assertStructurePreserved(a, c), /구조 또는 서식/)
    } finally { a.free(); b.free(); c.free() }
  })
}
