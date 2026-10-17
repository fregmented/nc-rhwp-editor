import type { EditorFactory, RequiredEditorApi, FilesAction } from '../../src/contracts.js'

// 함수 본문은 실행하지 않는다. P0의 통합 가정을 실제 SDK 타입에 대입한다.
export function assertEditorContract(factory: EditorFactory, editor: RequiredEditorApi,
  container: HTMLElement, bytes: ArrayBuffer, studioUrl: string): void {
  const mounted: Promise<RequiredEditorApi> = factory(container, { studioUrl })
  const loaded: Promise<{ pageCount: number }> = editor.loadFile(bytes, 'fixture.hwp')
  const hwp: Promise<Uint8Array> = editor.exportHwp()
  const hwpx: Promise<Uint8Array> = editor.exportHwpx()
  const saved: Promise<{ ok: true; wasDirty: boolean }> = editor.notifySaved('fixture.hwp')
  const disposed: void = editor.destroy()
  void [mounted, loaded, hwp, hwpx, saved, disposed]
}

export const actionTypeProbe = {
  id: 'rhwp-p0-type-probe',
  displayName: () => 'P0 타입 검증',
  iconSvgInline: () => '<svg/>',
  enabled: ({ nodes }) => nodes.length === 1,
  exec: async ({ nodes }) => nodes.length === 1,
} satisfies FilesAction
