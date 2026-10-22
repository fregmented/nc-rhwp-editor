// 이름 디코더에 진입하기 전에 중복/겹침 레코드의 누적 작업량도 제한한다.
export function validateFontMetadata(bytes) {
  const view = new DataView(bytes)
  const count = view.getUint16(4)
  if (12 + count * 16 > bytes.byteLength) throw new Error('글꼴 테이블이 손상되었습니다.')
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16
    if (view.getUint32(record) !== 0x6e616d65) continue
    const offset = view.getUint32(record + 8), length = view.getUint32(record + 12)
    if (length < 6 || offset > bytes.byteLength - length) throw new Error('글꼴 이름 테이블이 손상되었습니다.')
    const records = view.getUint16(offset + 2), storage = view.getUint16(offset + 4)
    if (records > 4096 || 6 + records * 12 > length || storage > length) throw new Error('글꼴 이름 레코드 한도를 초과했습니다.')
    let decoded = 0
    for (let n = 0; n < records; n++) {
      const at = offset + 6 + n * 12, size = view.getUint16(at + 8), start = view.getUint16(at + 10)
      decoded += size
      if (size > 16384 || decoded > 65536 || storage + start + size > length) throw new Error('글꼴 이름 디코딩 한도를 초과했습니다.')
    }
  }
}
