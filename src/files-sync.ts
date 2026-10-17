import { generateUrl } from '@nextcloud/router'

// opener를 공유하지 않는다. 알림에는 문서 내용/이름/토큰을 넣지 않으며,
// 수신자는 현재 로그인 세션으로 서버 메타데이터를 다시 조회한다.
export function openFilesChannel(): BroadcastChannel | undefined {
  try { return new BroadcastChannel(`rhwp-saved:${generateUrl('/apps/nc-rhwp-editor')}`) }
  catch { return undefined }
}

export function announceSaved(fileId: number): void {
  const channel = openFilesChannel()
  try { channel?.postMessage({ fileId: String(fileId) }) }
  catch { /* 알림 실패가 실제 저장 결과에 영향을 주지 않게 한다. */ }
  finally { channel?.close() }
}
