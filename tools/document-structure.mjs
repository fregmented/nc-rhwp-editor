// 고정 엔진의 의미 구조 지표. 비교 실패/미지원 개체는 원본 저장을 보수적으로 차단한다.
const parse = JSON.parse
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
      paragraphs.push({ length, shapes })
    }
    sections.push({ definition: parse(doc.getSectionDef(s)), paragraphs })
  }
  const controls = parse(doc.getControls()).map(control => {
    const { ctrlId, list: s, para: p, controlIndex: c } = control
    let properties = null
    switch (ctrlId) {
      case 'secd': case 'cold': break
      case 'tbl': properties = parse(doc.getTableProperties(s, p, c)); break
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

export function assertStructurePreserved(original, reloaded) {
  if (JSON.stringify(documentStructure(original)) !== JSON.stringify(documentStructure(reloaded))) {
    throw new Error('왕복 문서 구조 또는 서식이 달라 원본 저장을 차단했습니다.')
  }
}
