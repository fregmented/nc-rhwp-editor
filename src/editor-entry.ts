import { FileApiError, NextcloudFileClient, type FileMeta } from './api/nextcloud-file-client.js'
import { RhwpAdapter } from './adapters/rhwp-adapter.js'
import { generateUrl } from '@nextcloud/router'
import { announceSaved } from './files-sync.js'
import { UnsafeExportError } from './adapters/save-safety.js'
import { SaveAsBrowser } from './save-as-browser.js'
import { DraftStore, type Draft } from './drafts.js'
import type { LocalFontState } from './adapters/rhwp-adapter.js'

const root = document.querySelector<HTMLElement>('#rhwp-host')!
const save = document.querySelector<HTMLButtonElement>('#save')!
const copy = document.querySelector<HTMLButtonElement>('#copy')!
const status = document.querySelector<HTMLElement>('#save-status')!
const saveAsDialog = document.querySelector<HTMLTemplateElement>('#save-as-template')!.content.querySelector<HTMLDialogElement>('#save-as-dialog')!
const saveAs = saveAsDialog.querySelector<HTMLButtonElement>('#save-as')!
const saveAsName = saveAsDialog.querySelector<HTMLInputElement>('#save-as-name')!
const autosave = document.querySelector<HTMLInputElement>('#autosave')!
const showSaveAs = document.querySelector<HTMLButtonElement>('#show-save-as')!
let saveBrowser: SaveAsBrowser | undefined
const reopen = document.querySelector<HTMLAnchorElement>('#reopen')!
reopen.href = location.href
document.querySelector<HTMLAnchorElement>('#files-link')!.href = generateUrl('/apps/files/')
document.querySelector<HTMLAnchorElement>('#login-link')!.href = generateUrl('/login')
let adapter: RhwpAdapter | undefined
let meta: FileMeta | undefined
let busy = false
let dirty = false
let disconnect: (() => void) | undefined
let uncertain = false
const client = new NextcloudFileClient(Number(root.dataset.fileId))
const draftStore = new DraftStore(`${generateUrl('/apps/nc-rhwp-editor/')}\0${root.dataset.draftUser}`)
const draftEnabled = document.querySelector<HTMLInputElement>('#draft-enabled')!
const draftPanel = document.querySelector<HTMLElement>('#draft-panel')!
const draftStatus = document.querySelector<HTMLElement>('#draft-status')!
const draftList = document.querySelector<HTMLSelectElement>('#draft-list')!
let drafts: Draft[] = []
let restoredDraft: string | undefined
let draftBusy = false
const fontButtons = ['show-local-fonts', 'detect-local-fonts', 'clear-local-fonts'].map(id => document.querySelector<HTMLButtonElement>(`#${id}`)!)
const fontFile = document.querySelector<HTMLInputElement>('#local-font-file')!
const fontStatus = document.querySelector<HTMLElement>('#local-font-status')!
const fontList = document.querySelector<HTMLElement>('#local-font-list')!
function renderFonts(state: LocalFontState): void {
  const names = [...new Set([...state.imported, ...state.families])]
  fontList.replaceChildren(...names.slice(0, 100).map(name => {
    const item = document.createElement('li'); item.textContent = name; return item
  }))
  fontStatus.textContent = `${state.imported.length}개 파일 글꼴 · ${state.count}개 감지 글꼴.${state.method === 'font-presence-probe' ? ' 이 브라우저는 현재 문서 글꼴 확인만 지원합니다. TTF/OTF 파일도 선택할 수 있습니다.' : ''}${names.length > 100 ? ' 목록은 처음 100개만 표시합니다.' : ''}`
}
async function fontOperation(kind: 'detect' | 'import' | 'clear', file?: File): Promise<void> {
  if (busy || draftBusy || !adapter || !meta || saveAsDialog.open) return
  busy = true; controls()
  fontStatus.textContent = '로컬 글꼴을 준비하고 있습니다…'
  try {
    const fonts = adapter.fonts()
    if (kind === 'import' && (!file || file.size > 16 * 1024 * 1024)) throw new Error('TTF/OTF 파일은 16 MiB 이하여야 합니다.')
    // detect()는 사용자 클릭의 동기 구간에서 호출해 브라우저 권한 요청을 유지한다.
    const state = kind === 'detect' ? await fonts.detect() : kind === 'clear' ? await fonts.clear() : await fonts.importFile(await file!.arrayBuffer())
    renderFonts(state)
    status.textContent = '로컬 글꼴 설정을 반영했습니다. Nextcloud 원본 저장은 별도입니다.'
  } catch (error) {
    const detail = error && typeof error === 'object' && 'name' in error && error.name === 'NotAllowedError'
      ? '브라우저에서 로컬 글꼴 접근을 허용한 뒤 다시 시도하세요.'
      : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message : '브라우저 권한과 파일 형식을 확인하세요.'
    fontStatus.textContent = `글꼴을 불러오지 못했습니다. ${detail} 문서와 편집 내용을 유지합니다.`
  } finally { busy = false; fontFile.value = ''; controls() }
}
fontButtons[1]!.addEventListener('click', () => { void fontOperation('detect') })
fontButtons[2]!.addEventListener('click', () => { void fontOperation('clear') })
fontFile.addEventListener('change', () => { const file = fontFile.files?.[0]; if (file) void fontOperation('import', file) })

async function refreshDrafts(): Promise<void> {
  if (!meta) return
  drafts = await draftStore.list(meta.fileId)
  draftList.replaceChildren(...drafts.map(draft => {
    const option = document.createElement('option')
    option.value = draft.id
    option.textContent = `${new Date(draft.updated).toLocaleString()}${draft.etag !== meta!.etag ? ' (원본 변경됨)' : ''}`
    return option
  }))
  draftPanel.hidden = drafts.length === 0 && !draftEnabled.checked
  draftStatus.textContent = drafts.length ? '이 파일의 로컬 초안입니다. 복구는 서버 저장을 실행하지 않습니다.' : '보관된 초안이 없습니다. 공용 컴퓨터에서는 보관을 끄고 초안을 삭제하세요.'
  controls()
}

document.querySelector('#draft-delete')!.addEventListener('click', () => {
  if (!busy && !draftBusy && draftList.value) void draftStore.remove(draftList.value).then(refreshDrafts).catch(() => { draftStatus.textContent = '초안을 삭제하지 못했습니다.' })
})
document.querySelector('#draft-restore')!.addEventListener('click', () => { void (async () => {
  const draft = drafts.find(row => row.id === draftList.value)
  if (busy || draftBusy || !adapter || !meta || !draft || draft.format !== meta.format || !(draft.bytes instanceof Uint8Array)) return
  if (dirty && !window.confirm('현재 편집 내용을 선택한 초안으로 바꿀까요?')) return
  busy = true; controls()
  try {
    await adapter.open(new Uint8Array(draft.bytes).buffer, meta.name)
    meta = { ...meta, etag: draft.etag }
    restoredDraft = draft.id
    adapter.markDirty()
    autosave.checked = false
    status.textContent = '초안을 복구했습니다. 원본이 변경되었다면 덮어쓰기는 거절됩니다. 다른 이름으로 저장할 수 있습니다.'
  } catch { status.textContent = '초안을 복구하지 못했습니다. 초안은 보관합니다.' }
  finally { busy = false; controls() }
})() })
draftEnabled.addEventListener('change', () => { void refreshDrafts().catch(() => { draftStatus.textContent = '브라우저 초안 저장소에 접근할 수 없습니다.' }) })

window.addEventListener('message', event => {
  if (window.parent === window || event.source !== window.parent || event.origin !== location.origin || event.data?.type !== 'rhwp:request-close') return
  if (busy || draftBusy) { status.textContent = '작업 중입니다. 완료 후 다시 닫으세요.'; return }
  if ((dirty || uncertain) && !window.confirm('저장하지 않은 편집 내용이 있습니다. 편집기를 닫을까요?')) return
  window.parent.postMessage({ type: 'rhwp:close-approved' }, location.origin)
})

function controls(): void {
  for (const button of fontButtons) button.disabled = busy || draftBusy || !meta
  fontFile.disabled = busy || draftBusy || !meta
  for (const button of outputButtons) button.disabled = busy || draftBusy || !meta
  save.disabled = busy || !meta?.canUpdate
  copy.disabled = busy || !meta
  saveAs.disabled = busy || !meta?.canSaveAs || !saveBrowser?.canSave
  showSaveAs.disabled = busy || !meta?.canSaveAs
  saveAsName.disabled = busy || !meta?.canSaveAs
  autosave.disabled = busy || !meta?.canUpdate
  draftEnabled.disabled = busy || !meta?.canSaveAs
  for (const button of draftPanel.querySelectorAll<HTMLButtonElement>('button')) button.disabled = busy || draftBusy || !drafts.length
  draftPanel.querySelector<HTMLButtonElement>('#draft-restore')!.disabled ||= !meta?.canSaveAs
  saveAsDialog.querySelector<HTMLSelectElement>('#save-as-format')!.disabled = busy || !meta?.canSaveAs
  root.setAttribute('aria-busy', String(busy))
}

function message(error: unknown, opening = false): string {
  if (error instanceof UnsafeExportError) return error.message
  if (!(error instanceof FileApiError)) return '편집기 작업에 실패했습니다.'
  if (error.code === 'invalid_size_configuration') return '서버의 문서 크기 제한 설정(max_document_bytes)이 잘못되었습니다. 관리자에게 512~104857600 범위의 바이트 정수로 설정하도록 요청하세요. 기본값은 16777216(16 MiB)입니다.'
  if (error.code === 'server_memory_limit') return '서버의 PHP 가용 메모리가 문서 크기 제한에 비해 부족합니다. 관리자에게 PHP memory_limit과 max_document_bytes 설정을 확인하도록 요청하세요.'
  if (error.code === 'revision_unavailable') return '파일 수정 토큰(ETag)을 확인할 수 없습니다. 관리자에게 파일 스토리지 상태를 확인하도록 요청하세요.'
  if (error.code === 'locking_required') return 'Nextcloud 파일 잠금이 꺼져 있어 저장할 수 없습니다. 관리자에게 파일 잠금 설정을 확인하도록 요청하세요.'
  if (error.status === 401 || error.status === 403 || (error.status === 412 && error.code !== 'revision_conflict' && error.code !== 'open_conflict')) {
    return '로그인 세션 또는 권한을 확인하세요. 별도 창에서 다시 로그인한 뒤 재시도할 수 있습니다.'
  }
  if (error.status === 412) return '원본이 변경되어 충돌했습니다. 편집 사본을 다운로드하고 최신 원본을 새 창에서 여세요.'
  if (error.status === 423) return '파일이 잠겨 있습니다. 잠시 후 다시 저장하세요.'
  if (error.code === 'copy_exists') return '같은 이름의 파일이 있습니다. 기존 파일은 유지했습니다. 다른 이름을 입력하세요.'
  if (error.code === 'invalid_copy_name') return 'HWP 또는 HWPX 확장자의 유효한 새 파일 이름을 입력하세요.'
  if (error.status === 404) return '파일이 삭제되었거나 접근 권한이 회수되었습니다.'
  if (error.status === 413) return '문서 크기 제한을 초과했습니다.'
  if (error.code === 'protected_document') return '보호 문서 또는 보존을 확인하지 못한 문서 속성으로 원본 저장을 차단했습니다. 편집 사본을 다운로드하세요.'
  if (error.status === 415 || error.status === 422) return '지원하지 않거나 손상된 문서입니다. 원본 형식과 파일 상태를 확인하세요.'
  if (error.status === 507) return 'Nextcloud 저장 공간이 부족합니다.'
  if (error.code === 'invalid_save_response') return '저장 응답을 확인할 수 없습니다. 최신 원본을 별도 창에서 확인하세요.'
  return opening
    ? '통신 또는 서버 오류로 문서를 열지 못했습니다. 로그인 상태와 연결을 확인한 뒤 다시 여세요.'
    : '통신 또는 서버 오류입니다. 저장 결과를 확인할 수 없으므로 최신 원본을 별도 창에서 확인하세요.'
}

async function operation(upload: boolean, newName?: string, automatic = false, overwrite?: FileMeta): Promise<void> {
  if (busy || draftBusy || !adapter || !meta || (newName ? !meta.canSaveAs : upload && !meta.canUpdate)) return
  if (newName && !saveBrowser?.canSave) return
  busy = true
  uncertain = true
  const restoreFocus = automatic ? adapter.rememberFocus() : undefined
  controls()
  adapter.setBusy(true)
  status.focus({ preventScroll: true })
  let persisted = false
  status.removeAttribute('data-error')
  try {
    status.textContent = newName ? '다른 이름으로 저장 중…' : upload ? 'Nextcloud에 저장 중…' : '편집 사본 준비 중…'
    const outputFormat = newName ? (/\.hwpx$/i.test(newName) ? 'hwpx' : 'hwp') : meta.format
    const bytes = upload ? adapter.exportSafe(outputFormat) : await adapter.export(meta.format)
    if (upload) {
      meta = newName ? await client.saveAs(bytes, newName, saveBrowser?.folderId, overwrite) : await client.save(bytes, meta)
      persisted = true
      if (newName) {
        client.useFile(meta.fileId)
        history.replaceState(null, '', generateUrl('/apps/nc-rhwp-editor/editor/{fileId}', { fileId: meta.fileId }))
        reopen.href = location.href
        document.querySelector<HTMLElement>('#document-name')!.textContent = meta.name
        document.querySelector<HTMLElement>('#document-mode')!.textContent = meta.canUpdate ? '편집' : '열람 전용'
        saveAsName.value = meta.name.replace(/\.(hwp|hwpx)$/i, '-copy.$1')
      }
      announceSaved(meta.fileId)
      await adapter.notifyPersisted(meta.name)
      try {
        await draftStore.remove()
        if (restoredDraft) await draftStore.remove(restoredDraft)
        restoredDraft = undefined
        await refreshDrafts()
      } catch { draftStatus.textContent = '서버 저장은 완료되었으나 로컬 초안 정리에 실패했습니다. 초안 삭제를 다시 시도하세요.'; draftPanel.hidden = false }
      if (newName) saveBrowser?.close()
      document.title = meta.name
      uncertain = false
      status.textContent = newName ? `${overwrite ? '기존 파일' : '새 파일'} ${meta.name}에 저장했습니다. 이후 저장은 이 파일에 반영됩니다.` : 'Nextcloud에 저장했습니다.'
    } else {
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = meta.name.replace(/\.(hwp|hwpx)$/i, '-edited.$1')
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      status.textContent = '편집 사본 다운로드를 요청했습니다. 원본과 내용·서식이 다를 수 있습니다. Nextcloud 저장은 완료되지 않았습니다.'
    }
  } catch (error) {
    status.setAttribute('data-error', '')
    // 반복 실패/충돌에서는 자동 재시도를 중지하고 편집 상태를 보존한다.
    const stopped = autosave.checked
    autosave.checked = false
    status.textContent = persisted
      ? 'Nextcloud에는 저장되었지만 편집기의 저장 완료 처리가 실패했습니다. 창을 유지하고 최신 원본을 확인하세요.'
      : `${message(error)} 편집 내용을 유지합니다.${newName ? ' 생성한 이름의 사본이 있는지도 확인하세요.' : ''}${automatic || stopped ? ' 자동 저장을 중지했습니다.' : ''}`
    if (newName) saveBrowser?.showError(status.textContent)
  } finally {
    busy = false
    adapter.setBusy(false)
    controls()
    if (status.hasAttribute('data-error')) {
      if (saveAsDialog.open) saveAsName.focus({ preventScroll: true })
      else status.focus({ preventScroll: true })
    } else restoreFocus?.()
  }
}

const outputKinds = ['thumbnail', 'doc', 'pdf', 'print'] as const
const outputButtons = ['export-thumbnail', 'export-doc', 'export-pdf', 'print-document'].map(id => document.querySelector<HTMLButtonElement>(`#${id}`)!)
async function output(kind: typeof outputKinds[number]): Promise<void> {
  if (busy || draftBusy || !adapter || !meta || saveAsDialog.open) return
  busy = true
  controls()
  status.removeAttribute('data-error')
  status.textContent = kind === 'pdf' ? '인쇄 창에서 PDF로 저장을 선택하세요. 취소해도 편집 내용은 유지됩니다.'
    : kind === 'print' ? '인쇄 미리보기를 요청했습니다. 미리보기의 인쇄 버튼에서 프린터를 선택하세요.' : '다운로드 준비 중…'
  try {
    const blob = await adapter.output(kind, meta.name)
    if (blob) {
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = meta.name.replace(/\.(hwp|hwpx)$/i, kind === 'thumbnail' ? '-thumbnail.png' : '.doc')
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      status.textContent = kind === 'thumbnail' ? '첫 페이지 PNG 썸네일 다운로드를 요청했습니다. Nextcloud 원본 저장은 별도입니다.'
        : 'HTML 기반 DOC 다운로드를 요청했습니다. 고급 서식이 달라질 수 있습니다. Nextcloud 원본 저장은 별도입니다.'
    }
  } catch {
    status.setAttribute('data-error', '')
    status.textContent = '출력을 준비하지 못했습니다. 팝업 허용·문서 상태를 확인하고 다시 시도하세요. 편집 내용은 유지됩니다.'
  } finally { busy = false; controls() }
}
outputButtons.forEach((button, index) => button.addEventListener('click', () => { void output(outputKinds[index]!) }))

save.addEventListener('click', () => { void operation(true) })
showSaveAs.addEventListener('click', () => saveBrowser?.open())
copy.addEventListener('click', () => { void operation(false) })
autosave.addEventListener('change', () => {
  status.textContent = autosave.checked ? '자동 저장을 켰습니다. 변경 내용은 30초마다 안전성 검사 후 저장합니다.' : '자동 저장을 껐습니다.'
})
const autosaveTimer = window.setInterval(() => {
  if (autosave.checked && dirty && !busy && !saveAsDialog.open && meta?.canUpdate) void operation(true, undefined, true)
}, 30_000)
const draftTimer = window.setInterval(() => { void (async () => {
  if (!draftEnabled.checked || !dirty || busy || draftBusy || !meta?.canSaveAs || !adapter) return
  draftBusy = true; controls()
  try {
    const bytes = adapter.exportSafe(meta.format)
    await draftStore.save(meta, bytes)
    await refreshDrafts()
    draftStatus.textContent = '이 브라우저에 복구 초안을 보관했습니다. Nextcloud 원본 저장은 별도입니다.'
  } catch { draftEnabled.checked = false; draftPanel.hidden = false; draftStatus.textContent = '안전성 검사 또는 브라우저 저장 실패로 초안 보관을 중지했습니다. 편집 내용을 유지하고 사본 기능을 이용하세요.' }
  finally { draftBusy = false; controls() }
})() }, 30_000)
window.addEventListener('beforeunload', event => {
  // 업로드/응답 불명 상태는 Studio dirty 상태와 무관하게 보호한다.
  if (busy || uncertain || dirty) { event.preventDefault(); event.returnValue = '' }
})
window.addEventListener('pagehide', event => { if (!event.persisted) { clearInterval(autosaveTimer); clearInterval(draftTimer); disconnect?.(); adapter?.dispose() } })

async function start(): Promise<void> {
  // 로딩 실패 시 빈 편집기를 노출하지 않는다.
  const opened = await client.open()
  adapter = await RhwpAdapter.mount(document.querySelector<HTMLElement>('#rhwp-editor')!, root.dataset.studioUrl!)
  await adapter.open(opened.content, opened.meta.name)
  adapter.mountMenu(root, root.dataset.menuStyle!)
  saveBrowser = new SaveAsBrowser(saveAsDialog, client, controls, (name, overwrite) => { void operation(true, name, false, overwrite) })
  meta = opened.meta
  renderFonts(adapter.fonts().state())
  document.title = meta.name
  saveAsName.value = meta.name.replace(/\.(hwp|hwpx)$/i, '-copy.$1')
  disconnect = adapter.connect(value => {
    dirty = value
    if (!busy && value) status.textContent = '편집 내용이 변경되었습니다. 저장 또는 사본 기능을 이용하세요.'
  }, () => { if (!saveAsDialog.open) void operation(true) }, () => { void output('print') })
  document.querySelector<HTMLElement>('#document-name')!.textContent = meta.name
  document.querySelector<HTMLElement>('#document-mode')!.textContent = meta.canUpdate ? '편집' : '열람 전용'
  status.textContent = meta.canUpdate
    ? '문서를 열었습니다. 편집 후 Nextcloud에 저장하세요.'
    : '열람 전용: 권한 또는 문서 안전성 정책으로 원본을 저장할 수 없습니다. 사용 가능한 사본 기능을 이용하세요.'
  controls()
  try { await refreshDrafts() } catch { draftStatus.textContent = '브라우저 복구 초안에 접근할 수 없습니다.'; draftPanel.hidden = false }
}
void start().catch(error => {
  document.querySelector<HTMLElement>('#document-mode')!.textContent = '열기 불가'
  status.setAttribute('role', 'alert')
  status.textContent = `열기 실패: ${message(error, true)}`
  status.focus({ preventScroll: true })
})
