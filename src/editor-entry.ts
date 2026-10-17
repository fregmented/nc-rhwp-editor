import { FileApiError, NextcloudFileClient, type FileMeta } from './api/nextcloud-file-client.js'
import { RhwpAdapter } from './adapters/rhwp-adapter.js'
import { generateUrl } from '@nextcloud/router'
import { announceSaved } from './files-sync.js'
import { UnsafeExportError } from './adapters/save-safety.js'

const root = document.querySelector<HTMLElement>('#rhwp-host')!
const save = document.querySelector<HTMLButtonElement>('#save')!
const copy = document.querySelector<HTMLButtonElement>('#copy')!
const status = document.querySelector<HTMLElement>('#save-status')!
const saveAs = document.querySelector<HTMLButtonElement>('#save-as')!
const saveAsName = document.querySelector<HTMLInputElement>('#save-as-name')!
const autosave = document.querySelector<HTMLInputElement>('#autosave')!
document.querySelector<HTMLAnchorElement>('#reopen')!.href = location.href
document.querySelector<HTMLAnchorElement>('#files-link')!.href = generateUrl('/apps/files/')
document.querySelector<HTMLAnchorElement>('#login-link')!.href = generateUrl('/login')
let adapter: RhwpAdapter | undefined
let meta: FileMeta | undefined
let busy = false
let dirty = false
let disconnect: (() => void) | undefined
let uncertain = false
const client = new NextcloudFileClient(Number(root.dataset.fileId))

function controls(): void {
  save.disabled = busy || !meta?.canUpdate
  copy.disabled = busy || !meta
  saveAs.disabled = busy || !meta?.canSaveAs
  saveAsName.disabled = busy || !meta?.canSaveAs
  autosave.disabled = busy || !meta?.canUpdate
  root.setAttribute('aria-busy', String(busy))
}

function message(error: unknown, opening = false): string {
  if (error instanceof UnsafeExportError) return error.message
  if (!(error instanceof FileApiError)) return '편집기 작업에 실패했습니다.'
  if (error.status === 401 || error.status === 403 || (error.status === 412 && error.code !== 'revision_conflict' && error.code !== 'open_conflict')) {
    return '로그인 세션 또는 권한을 확인하세요. 별도 창에서 다시 로그인한 뒤 재시도할 수 있습니다.'
  }
  if (error.status === 412) return '원본이 변경되어 충돌했습니다. 편집 사본을 다운로드하고 최신 원본을 새 창에서 여세요.'
  if (error.status === 423) return '파일이 잠겨 있습니다. 잠시 후 다시 저장하세요.'
  if (error.code === 'copy_exists') return '같은 이름의 파일이 있습니다. 기존 파일은 유지했습니다. 다른 이름을 입력하세요.'
  if (error.code === 'invalid_copy_name') return '원본과 같은 확장자의 유효한 새 파일 이름을 입력하세요.'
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

async function operation(upload: boolean, newName?: string, automatic = false): Promise<void> {
  if (busy || !adapter || !meta || (newName ? !meta.canSaveAs : upload && !meta.canUpdate)) return
  busy = true
  uncertain = true
  const restoreFocus = automatic ? adapter.rememberFocus() : undefined
  controls()
  adapter.setBusy(true)
  status.focus({ preventScroll: true })
  let persisted = false
  try {
    status.textContent = newName ? '다른 이름으로 저장 중…' : upload ? 'Nextcloud에 저장 중…' : '편집 사본 준비 중…'
    const bytes = upload ? adapter.exportSafe(meta.format) : await adapter.export(meta.format)
    if (upload) {
      meta = newName ? await client.saveAs(bytes, newName) : await client.save(bytes, meta)
      persisted = true
      if (newName) {
        client.useFile(meta.fileId)
        history.replaceState(null, '', generateUrl('/apps/nc-rhwp-editor/editor/{fileId}', { fileId: meta.fileId }))
        document.querySelector<HTMLAnchorElement>('#reopen')!.href = location.href
        document.querySelector<HTMLElement>('#document-name')!.textContent = meta.name
        document.querySelector<HTMLElement>('#document-mode')!.textContent = meta.canUpdate ? '편집' : '열람 전용'
        saveAsName.value = meta.name.replace(/\.(hwp|hwpx)$/i, '-copy.$1')
      }
      announceSaved(meta.fileId)
      await adapter.notifyPersisted(meta.name)
      uncertain = false
      status.textContent = newName ? `새 파일 ${meta.name}에 저장했습니다. 이후 저장은 이 파일에 반영됩니다.` : 'Nextcloud에 저장했습니다.'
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
    // 반복 실패/충돌에서는 자동 재시도를 중지하고 편집 상태를 보존한다.
    const stopped = autosave.checked
    autosave.checked = false
    status.textContent = persisted
      ? 'Nextcloud에는 저장되었지만 편집기의 저장 완료 처리가 실패했습니다. 창을 유지하고 최신 원본을 확인하세요.'
      : `${message(error)} 편집 내용을 유지합니다.${newName ? ' 생성한 이름의 사본이 있는지도 확인하세요.' : ''}${automatic || stopped ? ' 자동 저장을 중지했습니다.' : ''}`
  } finally {
    busy = false
    adapter.setBusy(false)
    controls()
    if (document.activeElement === status) restoreFocus?.()
  }
}

save.addEventListener('click', () => { void operation(true) })
copy.addEventListener('click', () => { void operation(false) })
saveAs.addEventListener('click', () => {
  const name = saveAsName.value.trim()
  if (!name) { status.textContent = '새 파일 이름을 입력하세요.'; saveAsName.focus(); return }
  void operation(true, name)
})
autosave.addEventListener('change', () => {
  status.textContent = autosave.checked ? '자동 저장을 켰습니다. 변경 내용은 30초마다 안전성 검사 후 저장합니다.' : '자동 저장을 껐습니다.'
})
const autosaveTimer = window.setInterval(() => {
  if (autosave.checked && dirty && !busy && meta?.canUpdate) void operation(true, undefined, true)
}, 30_000)
window.addEventListener('beforeunload', event => {
  // 업로드/응답 불명 상태는 Studio dirty 상태와 무관하게 보호한다.
  if (busy || uncertain || dirty) { event.preventDefault(); event.returnValue = '' }
})
window.addEventListener('pagehide', event => { if (!event.persisted) { clearInterval(autosaveTimer); disconnect?.(); adapter?.dispose() } })

async function start(): Promise<void> {
  // 로딩 실패 시 빈 편집기를 노출하지 않는다.
  const opened = await client.open()
  adapter = await RhwpAdapter.mount(document.querySelector<HTMLElement>('#rhwp-editor')!, root.dataset.studioUrl!)
  await adapter.open(opened.content, opened.meta.name)
  meta = opened.meta
  saveAsName.value = meta.name.replace(/\.(hwp|hwpx)$/i, '-copy.$1')
  disconnect = adapter.connect(value => {
    dirty = value
    if (!busy && value) status.textContent = '편집 내용이 변경되었습니다. 저장 또는 사본 기능을 이용하세요.'
  }, () => { void operation(true) })
  document.querySelector<HTMLElement>('#document-name')!.textContent = meta.name
  document.querySelector<HTMLElement>('#document-mode')!.textContent = meta.canUpdate ? '편집' : '열람 전용'
  status.textContent = meta.canUpdate
    ? '문서를 열었습니다. 편집 후 Nextcloud에 저장하세요.'
    : '열람 전용: 권한 또는 문서 안전성 정책으로 원본을 저장할 수 없습니다. 사용 가능한 사본 기능을 이용하세요.'
  controls()
}
void start().catch(error => {
  document.querySelector<HTMLElement>('#document-mode')!.textContent = '열기 불가'
  status.setAttribute('role', 'alert')
  status.textContent = `열기 실패: ${message(error, true)}`
  status.focus({ preventScroll: true })
})
