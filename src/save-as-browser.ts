import { FileApiError, type FileMeta, type FolderListing, type NextcloudFileClient } from './api/nextcloud-file-client.js'

/** 다른 이름으로 저장에서만 사용하는 Nextcloud 폴더 선택기. */
export class SaveAsBrowser {
  private current?: FolderListing
  private request = 0
  private loading = false
  private readonly search: HTMLInputElement
  private readonly status: HTMLElement
  private readonly error: HTMLElement
  private readonly entries: HTMLElement
  private confirmation?: { name: string; folderId: number; target: FileMeta }

  constructor(private readonly dialog: HTMLDialogElement, private readonly client: NextcloudFileClient, private readonly changed: () => void,
    private readonly submit: (name: string, overwrite?: FileMeta) => void) {
    this.search = this.element<HTMLInputElement>('folder-search')
    this.status = this.element('folder-status')
    this.error = this.element('save-as-error')
    this.entries = this.element('folder-entries')
    this.element('folder-home').addEventListener('click', () => this.navigate(0))
    this.element('folder-up').addEventListener('click', () => { if (this.current?.parentId != null) this.navigate(this.current.parentId) })
    this.element('folder-refresh').addEventListener('click', () => { void this.load(this.current?.id, this.search.value.trim(), this.current?.offset ?? 0) })
    this.element('folder-previous').addEventListener('click', () => this.page(-100))
    this.element('folder-next').addEventListener('click', () => this.page(100))
    this.element('folder-search-form').addEventListener('submit', event => {
      event.preventDefault()
      void this.load(this.current?.id, this.search.value.trim())
    })
    this.element('cancel-save-as').addEventListener('click', () => dialog.close())
    this.element('save-as').addEventListener('click', () => { void this.prepareSave() })
    this.element('save-as-name').addEventListener('input', () => {
      const name = this.element<HTMLInputElement>('save-as-name').value
      if (/\.(hwp|hwpx)$/i.test(name)) this.element<HTMLSelectElement>('save-as-format').value = /\.hwpx$/i.test(name) ? 'hwpx' : 'hwp'
      this.clearConfirmation(); this.changed()
    })
    this.element('save-as-format').addEventListener('change', () => {
      const input = this.element<HTMLInputElement>('save-as-name')
      input.value = input.value.replace(/\.(hwp|hwpx)$/i, `.${this.element<HTMLSelectElement>('save-as-format').value}`)
      this.clearConfirmation(); this.changed()
    })
    this.element('overwrite-cancel').addEventListener('click', () => { this.clearConfirmation(); this.element<HTMLInputElement>('save-as-name').focus() })
    this.element('overwrite-accept').addEventListener('click', () => {
      const confirmation = this.confirmation
      if (!confirmation || !this.canSave || confirmation.folderId !== this.current?.id
        || confirmation.name !== this.element<HTMLInputElement>('save-as-name').value.trim()) return
      this.clearConfirmation()
      this.submit(confirmation.name, confirmation.target)
    })
    this.element('save-as-name').addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); this.element<HTMLButtonElement>('save-as').click() }
    })
    dialog.addEventListener('close', () => { dialog.hidden = true; this.request++; this.loading = false; this.changed() })
  }

  private element<T extends HTMLElement = HTMLElement>(id: string): T { return this.dialog.querySelector<T>(`#${id}`)! }
  get folderId(): number | undefined { return this.current?.id }
  get canSave(): boolean {
    const name = this.element<HTMLInputElement>('save-as-name').value.trim()
    return this.dialog.open && !this.loading && !!this.current && (this.current.canCreate
      || this.current.entries.some(entry => entry.name === name && entry.type === 'file' && entry.canUpdate))
  }

  open(): void {
    this.error.hidden = true
    this.clearConfirmation()
    this.current = undefined
    this.search.value = ''
    this.element<HTMLSelectElement>('save-as-format').value = /\.hwpx$/i.test(this.element<HTMLInputElement>('save-as-name').value) ? 'hwpx' : 'hwp'
    this.dialog.hidden = false
    this.dialog.showModal()
    this.element<HTMLInputElement>('save-as-name').select()
    void this.load()
  }

  close(): void { this.dialog.close() }
  showError(message: string): void { this.error.textContent = message; this.error.hidden = false }

  private clearConfirmation(): void { this.confirmation = undefined; this.element('overwrite-confirm').hidden = true }

  private async prepareSave(): Promise<void> {
    if (!this.canSave || !this.current) return
    const name = this.element<HTMLInputElement>('save-as-name').value.trim()
    if (!name) { this.showError('새 파일 이름을 입력하세요.'); return }
    const folderId = this.current.id
    const request = ++this.request
    this.clearConfirmation()
    this.error.hidden = true
    this.loading = true
    this.changed()
    let create = false
    try {
      const target = await this.client.target(name, folderId)
      if (request !== this.request || !this.dialog.open || name !== this.element<HTMLInputElement>('save-as-name').value.trim()) return
      if (!target) create = true
      else if (!target.canUpdate) this.showError('이 파일에는 덮어쓸 권한이 없거나 안전하게 저장할 수 없습니다. 다른 이름을 선택하세요.')
      else {
        this.confirmation = { name, folderId, target }
        this.element('overwrite-question').textContent = `${this.current.path === '/' ? '' : this.current.path}/${name} 파일이 이미 있습니다. 기존 내용을 덮어쓸까요?`
        this.element('overwrite-confirm').hidden = false
        this.element('overwrite-accept').focus()
      }
    } catch (error) {
      if (request === this.request && this.dialog.open) this.showError(error instanceof FileApiError && error.code === 'invalid_copy_name'
        ? 'HWP 또는 HWPX 확장자의 유효한 파일 이름을 입력하세요.' : '저장 대상을 확인하지 못했습니다. 파일 이름과 접근 권한을 확인한 뒤 다시 시도하세요.')
    } finally {
      if (request === this.request) { this.loading = false; this.changed() }
    }
    if (create && request === this.request && this.dialog.open) this.submit(name)
  }

  private navigate(id: number): void { this.search.value = ''; void this.load(id) }
  private page(delta: number): void {
    if (this.current) void this.load(this.current.id, this.search.value.trim(), Math.max(0, this.current.offset + delta))
  }

  private async load(id?: number, search = '', offset = 0): Promise<void> {
    const request = ++this.request
    this.loading = true
    this.clearConfirmation()
    this.error.hidden = true
    this.status.textContent = '폴더를 불러오는 중…'
    this.entries.replaceChildren()
    this.element('folder-entries').setAttribute('aria-busy', 'true')
    this.changed()
    try {
      const folder = await this.client.browse(id, search, offset)
      if (request !== this.request || !this.dialog.open) return
      this.current = folder
      this.element('folder-path').textContent = folder.path
      this.element<HTMLButtonElement>('folder-up').disabled = folder.parentId === null
      this.element<HTMLButtonElement>('folder-previous').disabled = folder.offset === 0
      this.element<HTMLButtonElement>('folder-next').disabled = folder.offset + folder.entries.length >= folder.total
      this.element('folder-page').textContent = folder.total ? `${folder.offset + 1}–${folder.offset + folder.entries.length} / ${folder.total}` : '0개'
      this.status.textContent = !folder.canCreate ? '이 폴더에는 저장할 권한이 없습니다. 다른 폴더를 선택하세요.'
        : folder.entries.length ? '폴더를 눌러 이동하거나, 파일을 눌러 이름을 선택하세요.' : '표시할 파일이나 폴더가 없습니다.'
      for (const entry of folder.entries) {
        const row = this.dialog.ownerDocument.createElement('li')
        const button = this.dialog.ownerDocument.createElement('button')
        button.type = 'button'
        button.dataset.type = entry.type
        button.textContent = `${entry.type === 'folder' ? '▸' : '·'} ${entry.name}`
        button.addEventListener('click', () => {
          if (entry.type === 'folder') this.navigate(entry.id)
          else {
            this.element<HTMLInputElement>('save-as-name').value = entry.name
            this.element<HTMLSelectElement>('save-as-format').value = /\.hwpx$/i.test(entry.name) ? 'hwpx' : 'hwp'
            this.clearConfirmation()
            this.changed()
            this.element<HTMLInputElement>('save-as-name').focus()
          }
        })
        row.append(button)
        this.entries.append(row)
      }
    } catch (error) {
      if (request !== this.request || !this.dialog.open) return
      // 실패한 폴더를 이전 선택으로 간주해 잘못된 위치에 저장하지 않는다.
      this.current = undefined
      this.status.textContent = error instanceof FileApiError && [401, 403].includes(error.status)
        ? '로그인 또는 폴더 접근 권한을 확인한 뒤 새로고침하세요.' : '폴더를 불러오지 못했습니다. 새로고침하거나 내 파일로 이동하세요.'
    } finally {
      if (request === this.request) {
        this.loading = false
        this.entries.setAttribute('aria-busy', 'false')
        this.changed()
      }
    }
  }
}
