import { createEditor } from '@rhwp/editor'

const root = document.querySelector<HTMLElement>('#poc')!
const input = document.querySelector<HTMLInputElement>('#document')!
const button = document.querySelector<HTMLButtonElement>('#export')!
const status = document.querySelector<HTMLElement>('#status')!

async function start(): Promise<void> {
  const url = new URL(root.dataset.studioUrl!, location.href)
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== location.origin) {
    throw new Error('동일 오리진 Studio URL이 필요합니다.')
  }
  url.searchParams.set('chrome', 'embed')
  const editor = await createEditor('#editor', { studioUrl: url.href })
  editor.element.title = 'RHWP 문서 편집기'
  let current: File | undefined
  input.disabled = false
  status.textContent = 'HWP 또는 HWPX 문서를 선택하세요.'
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return
    input.disabled = button.disabled = true
    current = undefined
    try {
      if (!/\.(hwp|hwpx)$/i.test(file.name)) throw new Error('HWP/HWPX 파일만 열 수 있습니다.')
      status.textContent = '문서 여는 중…'
      const result = await editor.loadFile(await file.arrayBuffer(), file.name)
      current = file
      status.textContent = `${file.name}: ${result.pageCount}페이지 · 편집 후 내보내세요.`
    } catch (error) {
      status.textContent = `열기 실패: ${String(error)}`
    } finally {
      input.disabled = false
      button.disabled = !current
      input.value = ''
    }
  })
  button.addEventListener('click', async () => {
    if (!current) return
    input.disabled = button.disabled = true
    try {
      const bytes = /\.hwpx$/i.test(current.name) ? await editor.exportHwpx() : await editor.exportHwp()
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' })
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = current.name.replace(/\.(hwp|hwpx)$/i, '-edited.$1')
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
      // 다운로드로 NC 영속화가 확인된 것은 아니므로 notifySaved를 호출하지 않는다.
      status.textContent = '편집 사본 내보내기를 요청했습니다. Nextcloud 원본은 갱신되지 않았습니다.'
    } catch (error) {
      status.textContent = `내보내기 실패: ${String(error)} · 편집 내용을 유지합니다.`
    } finally {
      input.disabled = button.disabled = false
    }
  })
  window.addEventListener('pagehide', () => editor.destroy(), { once: true })
}

void start().catch(error => { status.textContent = `편집기 준비 실패: ${String(error)}` })
