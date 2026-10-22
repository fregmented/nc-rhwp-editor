import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectFontFace } from '../../tools/font-selection.mjs'
const face = (weight, slant = 'normal') => ({ hostReference: { face: { weight, slant, id: `${weight}-${slant}` } } })
for (const weight of [200, 300, 500, 900]) for (const requested of [400, 700]) for (const slant of ['normal', 'italic']) {
  test(`가져온 ${weight}/${slant}: 문서 ${requested} 요청에 실제 face 반환`, () => {
    const record = face(weight, slant)
    assert.equal(selectFontFace([record], { weight: requested, slant }), record)
    assert.equal(record.hostReference.face.weight, weight)
  })
}
test('여러 face는 slant와 CSS 두께 탐색 순서로 선택한다', () => {
  const faces = [face(300), face(500), face(700), face(400, 'italic'), face(700, 'italic')]
  assert.equal(selectFontFace(faces, { weight: 400, slant: 'normal' }), faces[1])
  assert.equal(selectFontFace(faces, { weight: 700, slant: 'italic' }), faces[4])
  assert.equal(selectFontFace(faces, { weight: 400, slant: 'italic' }), faces[3])
  assert.equal(selectFontFace([], { weight: 400, slant: 'normal' }), null)
})
