import { generateUrl } from '@nextcloud/router'

/** 동일한 편집 셸을 대형 dialog에 넣고 종료 판단은 편집 셸에 위임한다. */
export function openEditorModal(fileId: string, name: string): void {
  if (document.querySelector('#rhwp-modal')) return
  const dialog = document.createElement('dialog')
  dialog.id = 'rhwp-modal'
  dialog.setAttribute('aria-label', `${name} — RHWP 편집기`)
  Object.assign(dialog.style, { position: 'fixed', inset: '0', margin: 'auto', width: '96vw', height: '94dvh', maxWidth: 'none', maxHeight: 'none', padding: '0', border: '0', display: 'flex', flexDirection: 'column' })
  const close = document.createElement('button')
  close.textContent = '편집기 닫기'
  close.style.minHeight = '44px'
  const frame = document.createElement('iframe')
  frame.title = `${name} — RHWP 문서 편집기`
  frame.src = generateUrl('/apps/nc-rhwp-editor/editor/{fileId}', { fileId })
  Object.assign(frame.style, { width: '100%', flex: '1', minHeight: '0', border: '0' })
  const requestClose = () => {
    // 편집 SDK가 아직 생성되지 않은 로딩/인증 오류 화면도 닫을 수 있다.
    if (!frame.contentDocument?.querySelector('#rhwp-editor iframe')) { dialog.close(); return }
    frame.contentWindow?.postMessage({ type: 'rhwp:request-close' }, location.origin)
  }
  close.addEventListener('click', requestClose)
  dialog.addEventListener('cancel', event => { event.preventDefault(); requestClose() })
  // Files 전역 단축키의 preventDefault보다 먼저 모달 자체의 Esc를 처리한다.
  // iframe 내부 키 입력은 여기로 전파되지 않아 Studio의 Esc 동작을 유지한다.
  const shortcut = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !(event.target instanceof Node) || !dialog.contains(event.target)) return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) requestClose()
  }
  window.addEventListener('keydown', shortcut, true)
  const receive = (event: MessageEvent) => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow || event.data?.type !== 'rhwp:close-approved') return
    dialog.close()
  }
  window.addEventListener('message', receive)
  dialog.addEventListener('close', () => {
    window.removeEventListener('message', receive)
    window.removeEventListener('keydown', shortcut, true)
    dialog.remove()
  }, { once: true })
  dialog.append(close, frame)
  document.body.append(dialog)
  dialog.showModal()
  close.focus()
}
