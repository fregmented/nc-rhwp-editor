// 자체 호스팅 Studio 전용. 글꼴 바이트는 이 창의 메모리에만 보관한다.
import { detectLocalFonts, clearStoredLocalFonts, getLocalFontState, getLocalFonts,
  readSfntFontNames, setHostFontProvider, getHostFontState } from '@/core/local-fonts'
import { validateFontMetadata } from './font-metadata.mjs'

export function createNextcloudFonts({ documentFonts, changed }) {
  const imported = new Map()
  let serial = 0
  let revision = 0
  const loadedFaces = new Set()
  const printStyle = document.createElement('style')
  printStyle.id = 'nc-local-font-faces'
  document.head.append(printStyle)
  const urls = new Set()
  function snapshot() {
    return { ...getLocalFontState(), imported: [...imported.values()].map(entry => entry.face.family),
      families: getLocalFonts({ includeRegistered: true }), hostError: getHostFontState().lastError }
  }
  async function publish() {
    revision++
    if (!imported.size) await setHostFontProvider(null)
    else await setHostFontProvider({
      async getSnapshot() { return { revision: String(revision), faces: [...imported.values()].map(entry => entry.face) } },
      async readFace(id, expected) {
        if (expected !== String(revision) || !imported.has(id)) throw new Error('글꼴 목록이 변경되었습니다.')
        return { bytes: imported.get(id).bytes.slice(0) }
      },
      subscribe() { return () => {} },
    })
    changed([...new Set([...documentFonts(), ...snapshot().imported])])
  }
  return {
    version: 1,
    state: snapshot,
    async detect() {
      await detectLocalFonts({ force: true, includeRegistered: true, candidateFamilies: documentFonts() })
      changed([...new Set([...documentFonts(), ...snapshot().imported])])
      return snapshot()
    },
    async importFile(bytes) {
      if (Object.prototype.toString.call(bytes) !== '[object ArrayBuffer]' || bytes.byteLength < 12 || bytes.byteLength > 16 * 1024 * 1024) throw new Error('글꼴은 16 MiB 이하의 TTF/OTF 파일이어야 합니다.')
      bytes = await new Blob([bytes]).arrayBuffer()
      if (imported.size >= 16 || [...imported.values()].reduce((sum, entry) => sum + entry.bytes.byteLength, bytes.byteLength) > 64 * 1024 * 1024) throw new Error('한 창에서 최대 16개·합계 64 MiB의 글꼴을 사용할 수 있습니다.')
      const tag = new DataView(bytes).getUint32(0)
      if (tag !== 0x00010000 && tag !== 0x4f54544f) throw new Error('TTF/OTF 단일 글꼴 파일을 선택하세요. TTC/WOFF는 지원하지 않습니다.')
      validateFontMetadata(bytes)
      const names = await readSfntFontNames({ blob: async () => new Blob([bytes]) })
      const family = names.families.find(name => /[가-힣]/.test(name)) ?? names.families[0]
      if (!family || family.length > 200 || /[\u0000-\u001f]/.test(family)) throw new Error('글꼴의 이름을 확인할 수 없습니다.')
      const style = (names.styles[0] ?? 'Regular').slice(0, 200)
      let weight = /bold/i.test(style) ? 700 : 400
      let slant = /italic|oblique/i.test(style) ? 'italic' : 'normal'
      const tables = new DataView(bytes)
      const count = tables.getUint16(4)
      if (12 + count * 16 <= bytes.byteLength) for (let i = 0; i < count; i++) {
        const record = 12 + i * 16
        if (tables.getUint32(record) !== 0x4f532f32) continue
        const offset = tables.getUint32(record + 8), length = tables.getUint32(record + 12)
        if (length >= 6 && offset <= bytes.byteLength - length) {
          const value = tables.getUint16(offset + 4)
          if (value >= 1 && value <= 1000) weight = value
          if (length >= 64 && (tables.getUint16(offset + 62) & 0x201)) slant = 'italic'
        }
      }
      if ([...imported.values()].some(entry => entry.face.family === family && entry.face.weight === weight && entry.face.slant === slant)) throw new Error('같은 글꼴·스타일이 이미 불러와져 있습니다. 목록을 지운 뒤 다시 선택하세요.')
      const aliases = [...new Set([family, ...names.families, ...names.fullNames, ...names.postscriptNames])].filter(name => name.length <= 200).slice(0, 8)
      const faces = aliases.map(alias => new FontFace(alias, bytes.slice(0), { weight: String(weight), style: slant }))
      await Promise.all(faces.map(face => face.load()))
      const id = `local-${++serial}`
      const url = URL.createObjectURL(new Blob([bytes], { type: tag === 0x4f54544f ? 'font/otf' : 'font/ttf' }))
      const rules = aliases.map(alias => `@font-face { font-family: ${JSON.stringify(alias)}; src: url(${JSON.stringify(url)}); font-weight: ${weight}; font-style: ${slant}; }`).join('\n')
      imported.set(id, { bytes: bytes.slice(0), face: { id, family, fullName: names.fullNames.find(name => name.length <= 200) ?? family,
        postscriptName: names.postscriptNames.find(name => name.length <= 200) ?? '', style, aliases, weight, slant } })
      for (const face of faces) { document.fonts.add(face); loadedFaces.add(face) }
      urls.add(url)
      printStyle.textContent += rules + '\n'
      await publish()
      return snapshot()
    },
    async clear() {
      // 메모리 자원은 저장소 삭제 실패와 무관하게 해제한다.
      imported.clear()
      for (const face of loadedFaces) document.fonts.delete(face)
      loadedFaces.clear()
      for (const url of urls) URL.revokeObjectURL(url)
      urls.clear()
      printStyle.textContent = ''
      await publish()
      await clearStoredLocalFonts()
      changed(documentFonts())
      return snapshot()
    },
  }
}
