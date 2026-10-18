import { DefaultType, FileType, Permission, registerFileAction, type IFileAction, type INode } from '@nextcloud/files'
import { getClient, getDefaultPropfind, resultToNode } from '@nextcloud/files/dav'
import { emit } from '@nextcloud/event-bus'
import { generateUrl } from '@nextcloud/router'
import { openFilesChannel } from './files-sync.js'
import { openEditorModal } from './editor-modal.js'

const opened = new Map<string, INode>()
const refreshing = new Set<string>()
const pending = new Set<string>()
let dav: ReturnType<typeof getClient> | undefined

export function canOpen(nodes: INode[]): boolean {
  if (nodes.length !== 1) return false
  const node = nodes[0]!
  // 서버 API가 현재 int fileId를 받으므로 정확하게 표현할 수 없는 ID는 거부한다.
  return node.type === FileType.File && /\.(hwp|hwpx)$/i.test(node.basename)
    && (node.permissions & Permission.READ) !== 0
    && /^\d+$/.test(node.id ?? '') && Number.isSafeInteger(Number(node.id)) && Number(node.id) > 0
}

async function refresh(id: string): Promise<void> {
  const node = opened.get(id)
  if (!node) return
  if (refreshing.has(id)) { pending.add(id); return }
  refreshing.add(id)
  try {
    dav ??= getClient()
    // webdav stat은 details:true일 때만 NC fileid/permissions 원시 props를 보존한다.
    const response = await dav.stat(`${node.root}${node.path}`, { data: getDefaultPropfind(), details: true })
    if (!('data' in response)) return
    const latest = resultToNode(response.data)
    // 이동/권한 회수/동일 경로 대체 파일은 예전 행에 적용하지 않는다.
    if (latest.id !== id) return
    opened.set(id, latest)
    emit('files:node:updated', latest)
  } catch {
    // 목록 자동 갱신 실패는 저장 결과를 바꾸지 않는다. 다음 포커스 때 재조회한다.
  } finally {
    refreshing.delete(id)
    // 저장 직전 포커스 조회가 진행 중이어도 저장 후 알림을 놓치지 않는다.
    if (pending.delete(id)) void refresh(id)
  }
}

const action = {
  id: 'rhwp-open',
  displayName: () => 'RHWP로 열기',
  title: () => 'RHWP를 새 창에서 열기',
  iconSvgInline: () => '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="M6 2h8l4 4v16H6V2zm2 2v16h8V8h-4V4H8zm1 7h6v2H9v-2zm0 4h6v2H9v-2z"/></svg>',
  enabled: ({ nodes }) => canOpen(nodes),
  exec: async ({ nodes }) => {
    if (!canOpen(nodes)) return false
    const node = nodes[0]
    opened.set(node.id!, node)
    // 사용자 클릭의 동기 구간에서 실행해 팝업 차단을 줄인다.
    window.open(generateUrl('/apps/nc-rhwp-editor/editor/{fileId}', { fileId: node.id! }), '_blank', 'noopener,noreferrer')
    return null // noopener는 성공 시에도 null을 반환하므로 성공 여부를 추측하지 않는다.
  },
  order: 25,
} satisfies IFileAction

registerFileAction(action)
registerFileAction({
  ...action,
  id: 'rhwp-preview',
  displayName: () => 'RHWP 미리보기·편집',
  title: () => 'RHWP 미리보기·편집',
  default: DefaultType.DEFAULT,
  order: 24,
  exec: async ({ nodes }) => {
    if (!canOpen(nodes)) return false
    const node = nodes[0]!
    opened.set(node.id!, node)
    openEditorModal(node.id!, node.basename)
    return null
  },
} satisfies IFileAction)
const channel = openFilesChannel()
if (channel) channel.onmessage = event => {
  const id: unknown = event.data?.fileId
  if (typeof id === 'string' && opened.has(id)) void refresh(id)
}
// BroadcastChannel 미지원/알림 유실 시에도 목록으로 돌아오면 최신 DAV 메타를 조회한다.
window.addEventListener('focus', () => { for (const id of opened.keys()) void refresh(id) })
