import { createEditor } from '@rhwp/editor'
import type { DocumentFormat } from '../api/nextcloud-file-client.js'
import { checkedExport, UnsafeExportError } from './save-safety.js'
import { mountEditorMenu } from './editor-menu.js'

interface SafetyBridge {
  version: 1
  isDirty(): boolean
  markDirty(): void
  export(format: DocumentFormat): unknown
  subscribe(listener: (dirty: boolean) => void): () => void
}

export class RhwpAdapter {
  private constructor(private readonly editor: Awaited<ReturnType<typeof createEditor>>) {}

  static async mount(container: HTMLElement, studioUrl: string): Promise<RhwpAdapter> {
    const url = new URL(studioUrl, location.href)
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== location.origin) {
      throw new Error('동일 오리진 Studio URL이 필요합니다.')
    }
    url.searchParams.set('chrome', 'embed')
    const editor = await createEditor(container, { studioUrl: url.href })
    editor.element.title = 'RHWP 문서 편집기'
    return new RhwpAdapter(editor)
  }

  open(content: ArrayBuffer, name: string) { return this.editor.loadFile(content, name) }
  markDirty(): void { this.safety().markDirty() }
  mountMenu(host: HTMLElement, stylesheet: string): void {
    mountEditorMenu(this.editor.element.contentDocument!, host, stylesheet)
  }
  private safety(): SafetyBridge {
    const host = this.editor.element.contentWindow as (Window & { rhwpStudio?: { nextcloudSafety?: SafetyBridge } }) | null
    const bridge = host?.rhwpStudio?.nextcloudSafety
    if (bridge?.version !== 1) throw new UnsafeExportError('저장 안전성 브리지를 확인할 수 없어 원본 저장을 차단했습니다.')
    return bridge
  }
  exportSafe(format: DocumentFormat): Uint8Array {
    try { return checkedExport(this.safety().export(format), format) }
    catch (error) { throw error instanceof UnsafeExportError ? error : new UnsafeExportError('내용·서식 변경, 미지원 개체 또는 문서 보호로 안전한 내보내기를 확인하지 못해 원본 저장을 차단했습니다. 편집 사본을 다운로드하세요.') }
  }
  connect(onDirty: (dirty: boolean) => void, onSave: () => void): () => void {
    const bridge = this.safety()
    const unsubscribe = bridge.subscribe(onDirty)
    onDirty(bridge.isDirty())
    const frameDocument = this.editor.element.contentDocument!
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (!event.repeat) onSave()
      }
    }
    frameDocument.addEventListener('keydown', shortcut, true)
    document.addEventListener('keydown', shortcut, true)
    return () => {
      unsubscribe()
      frameDocument.removeEventListener('keydown', shortcut, true)
      document.removeEventListener('keydown', shortcut, true)
    }
  }
  export(format: DocumentFormat): Promise<Uint8Array> {
    return format === 'hwp' ? this.editor.exportHwp() : this.editor.exportHwpx()
  }
  notifyPersisted(name: string) { return this.editor.notifySaved(name) }

  rememberFocus(): (() => void) | undefined {
    if (document.activeElement !== this.editor.element) return
    const active = this.editor.element.contentDocument?.activeElement as HTMLElement | null
    return () => { if (active?.isConnected && typeof active.focus === 'function') active.focus({ preventScroll: true }) }
  }

  setBusy(busy: boolean): void {
    // export→응답→notifySaved 사이 추가 편집이 dirty 해제에 휩쓸리지 않게 한다.
    if (busy) this.editor.element.blur()
    this.editor.element.inert = busy
    this.editor.element.style.pointerEvents = busy ? 'none' : ''
  }
  dispose(): void { this.editor.destroy() }
}
