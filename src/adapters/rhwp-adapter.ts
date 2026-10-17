import { createEditor } from '@rhwp/editor'
import type { DocumentFormat } from '../api/nextcloud-file-client.js'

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
  export(format: DocumentFormat): Promise<Uint8Array> {
    return format === 'hwp' ? this.editor.exportHwp() : this.editor.exportHwpx()
  }
  notifyPersisted(name: string) { return this.editor.notifySaved(name) }

  setBusy(busy: boolean): void {
    // export→응답→notifySaved 사이 추가 편집이 dirty 해제에 휩쓸리지 않게 한다.
    if (busy) this.editor.element.blur()
    this.editor.element.inert = busy
    this.editor.element.style.pointerEvents = busy ? 'none' : ''
  }
  dispose(): void { this.editor.destroy() }
}
