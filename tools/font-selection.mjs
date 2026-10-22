// 실제 face의 weight/slant는 유지하고 문서의 400/700 요청에 가장 가까운 face를 선택한다.
export function selectFontFace(candidates, style) {
  const rank = record => {
    const face = record.hostReference.face
    const slant = face.slant === style.slant ? 0
      : face.slant !== 'normal' && style.slant !== 'normal' ? 1 : 2
    // CSS Fonts의 400~500 예외와 일반적인 위/아래 두께 탐색 순서.
    const w = face.weight, target = style.weight
    const weight = target >= 400 && target <= 500
      ? w >= target && w <= 500 ? w - target : w < target ? 1000 + target - w : 2000 + w - target
      : target < 400 ? w <= target ? target - w : 1000 + w - target
        : w >= target ? w - target : 1000 + target - w
    return slant * 10000 + weight
  }
  return [...candidates].sort((a, b) => rank(a) - rank(b)
    || a.hostReference.face.id.localeCompare(b.hostReference.face.id))[0] ?? null
}
