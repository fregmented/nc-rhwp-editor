import type { createEditor, RhwpEditor } from '@rhwp/editor'
import type { IFileAction } from '@nextcloud/files'

// 업스트림 공개 타입과 컴파일 시 비교한다. 런타임 통합은 P1/P3에서 구현한다.
export type EditorFactory = typeof createEditor
export type RequiredEditorApi = Pick<RhwpEditor,
  'loadFile' | 'exportHwp' | 'exportHwpx' | 'notifySaved' | 'destroy'>
export type FilesAction = IFileAction
