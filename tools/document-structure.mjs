// 고정 엔진의 의미 구조 지표. 비교 실패/미지원 개체는 원본 저장을 보수적으로 차단한다.
const parse = JSON.parse
function properties(json) {
  const { charShapeId, paraShapeId, borderFillId, ...props } = parse(json)
  if (props.fillType === 'none' && Number.isInteger(props.patternType) && props.patternType <= 0) {
    props.patternType = 0
    props.patternColor = '#000000'
  }
  return props
}
export function documentStructure(doc) {
  const info = parse(doc.getDocumentInfo())
  const sections = []
  let characters = 0
  for (let s = 0; s < doc.getSectionCount(); s++) {
    const paragraphs = []
    for (let p = 0; p < doc.getParagraphCount(s); p++) {
      const length = doc.getParagraphLength(s, p)
      characters += length
      if (characters > 100_000) throw new Error('문서 구조 검사 한도를 초과했습니다.')
      // 서식 ID의 재배치는 허용하되 실제 글꼴/속성은 비교한다.
      const shapes = []
      for (const run of parse(doc.getCharShapeRuns(s, p, 0, length))) {
        const { charShapeId, borderFillId, ...props } = parse(doc.getCharPropertiesAt(s, p, run.startOffset))
        // RHWP fill_json_values/style_resolver에서 모두 칠하지 않는 상태다.
        // HWP의 미사용 무늬(-1/#999999)는 HWPX에서 0/#000000으로 재로드된다.
        // 활성 채우기·무늬나 그 외 서식 차이는 그대로 검사한다.
        if (props.fillType === 'none' && Number.isInteger(props.patternType) && props.patternType <= 0) {
          props.patternType = 0
          props.patternColor = '#000000'
        }
        const previous = shapes.at(-1)
        if (previous && previous.end === run.startOffset && JSON.stringify(previous.props) === JSON.stringify(props)) previous.end = run.endOffset
        else shapes.push({ start: run.startOffset, end: run.endOffset, props })
      }
      paragraphs.push({ length, shapes, properties: properties(doc.getParaPropertiesAt(s, p)) })
    }
    sections.push({ definition: parse(doc.getSectionDef(s)), paragraphs })
  }
  const controls = parse(doc.getControls()).map(control => {
    const { ctrlId, list, para, controlIndex: c } = control
    // getControls의 list는 section이 아니라 HWP 커서 리스트 ID다.
    // 셀/글상자 내부 개체는 현 검증 API 범위 밖이므로 묵인하지 않는다.
    if (list !== 0) throw new Error('구조 검증 미지원: 표/글상자 내부 개체')
    let s = 0, p = para
    while (s < sections.length && p >= sections[s].paragraphs.length) p -= sections[s++].paragraphs.length
    if (s >= sections.length) throw new Error('문서 개체 위치를 확인할 수 없습니다.')
    let properties = null
    switch (ctrlId) {
      case 'secd': case 'cold': break
      case 'tbl': properties = tableStructure(doc, s, p, c, length => {
        characters += Math.max(1, length)
        if (characters > 100_000) throw new Error('문서 구조 검사 한도를 초과했습니다.')
      }); break
      case 'eqed': properties = parse(doc.getEquationProperties(s, p, c, -1, 0)); break
      case 'head': properties = parse(doc.getHeaderFooter(s, true, 0)); break
      case 'foot': properties = parse(doc.getHeaderFooter(s, false, 0)); break
      case 'fn': properties = parse(doc.getFootnoteInfo(s, p, c)); break
      case 'gso':
        // 그림으로 확인되지 않는 도형/복합 개체는 예외로 저장을 차단한다.
        properties = { picture: parse(doc.getPictureProperties(s, p, c)), image: Array.from(doc.getControlImageData(s, p, '[]', c)) }
        break
      default: throw new Error('구조 검증 미지원 개체: ' + ctrlId)
    }
    return { ctrlId, properties }
  })
  return { text: doc.getTextFileUnicode(), fonts: info.fontsUsed, sections, controls }
}

function tableStructure(doc, s, p, c, budget) {
  const dimensions = parse(doc.getTableDimensions(s, p, c))
  const cells = []
  for (let cell = 0; cell < dimensions.cellCount; cell++) {
    budget(1)
    const paragraphs = []
    for (let cp = 0; cp < doc.getCellParagraphCount(s, p, c, cell); cp++) {
      const args = [s, p, c, cell, cp]
      const length = doc.getCellParagraphLength(...args)
      budget(length)
      const shapes = []
      // 모든 위치를 확인하고 동일한 의미 속성은 run으로 합친다. 빈 문단도 검사한다.
      for (let offset = 0; offset < Math.max(1, length); offset++) {
        const props = properties(doc.getCellCharPropertiesAt(...args, offset))
        const previous = shapes.at(-1)
        if (previous && JSON.stringify(previous.props) === JSON.stringify(props)) previous.end = offset + 1
        else shapes.push({ start: offset, end: offset + 1, props })
      }
      paragraphs.push({ text: doc.getTextInCell(...args, 0, length), length,
        properties: properties(doc.getCellParaPropertiesAt(...args)), shapes })
    }
    cells.push({ info: parse(doc.getCellInfo(s, p, c, cell)),
      properties: properties(doc.getCellProperties(s, p, c, cell)), paragraphs })
  }
  return { dimensions, properties: properties(doc.getTableProperties(s, p, c)), cells }
}

export function assertStructurePreserved(original, reloaded) {
  if (JSON.stringify(documentStructure(original)) !== JSON.stringify(documentStructure(reloaded))) {
    throw new Error('왕복 문서 구조 또는 서식이 달라 원본 저장을 차단했습니다.')
  }
}
