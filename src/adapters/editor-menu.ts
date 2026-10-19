/** 동일 오리진 RHWP의 기존 파일 메뉴에 호스트 소유 저장 UI를 연결한다. */
export function mountEditorMenu(frame: Document, host: HTMLElement, stylesheet: string): void {
  const menu = frame.querySelector<HTMLElement>('[data-menu="file"] .menu-dropdown')
  const footer = frame.querySelector<HTMLElement>('#status-bar')
  if (!menu || !footer) throw new Error('RHWP 파일 메뉴 계약을 확인할 수 없습니다.')
  const style = frame.createElement('link')
  style.rel = 'stylesheet'
  style.href = stylesheet
  frame.head.append(style)

  const controls = host.querySelector<HTMLElement>('#rhwp-controls')!
  const status = host.querySelector<HTMLElement>('#save-status')!
  const saveAs = host.querySelector<HTMLTemplateElement>('#save-as-template')!.content.querySelector<HTMLDialogElement>('#save-as-dialog')!
  frame.body.append(saveAs)
  for (const child of controls.children) {
    if (child.matches('button, a, label')) child.classList.add('md-item')
  }
  controls.hidden = false
  menu.prepend(controls)
  menu.classList.add('nc-file-menu')
  footer.prepend(status)
  // RHWP 자체 컨트롤러를 통해 닫아 내부 openMenu 상태도 맞춘다.
  const closeMenu = () => frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  controls.addEventListener('click', event => {
    const action = (event.target as HTMLElement).closest('button, a')
    if (action?.matches('#save, #show-save-as, #copy, #export-thumbnail, #export-doc, #export-pdf, #print-document, a')) closeMenu()
  }, true)
  const helpButton = controls.querySelector<HTMLButtonElement>('#show-save-help')!
  const help = controls.querySelector<HTMLElement>('#save-help-panel')!
  helpButton.addEventListener('click', () => {
    help.hidden = !help.hidden
    helpButton.setAttribute('aria-expanded', String(!help.hidden))
  })
  const fontsButton = controls.querySelector<HTMLButtonElement>('#show-local-fonts')!
  const fonts = controls.querySelector<HTMLElement>('#local-font-panel')!
  fontsButton.addEventListener('click', () => {
    fonts.hidden = !fonts.hidden
    fontsButton.setAttribute('aria-expanded', String(!fonts.hidden))
  })
}
