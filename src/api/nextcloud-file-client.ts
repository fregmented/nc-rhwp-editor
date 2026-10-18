import axios, { isAxiosError } from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'

export type DocumentFormat = 'hwp' | 'hwpx'
export interface FolderListing {
  id: number
  path: string
  parentId: number | null
  canCreate: boolean
  entries: { id: number; name: string; type: 'folder' | 'file'; canUpdate: boolean }[]
  total: number
  offset: number
}
export interface FileMeta {
  fileId: number
  name: string
  format: DocumentFormat
  size: number
  etag: string
  canRead: boolean
  canUpdate: boolean
  canSaveAs?: boolean
}

export class FileApiError extends Error {
  constructor(public readonly status: number, public readonly code: string) {
    super(code)
  }
}

function metadata(value: unknown, fileId: number): FileMeta {
  const meta = value as Partial<FileMeta> | null
  if (!meta || meta.fileId !== fileId || typeof meta.name !== 'string'
    || !['hwp', 'hwpx'].includes(meta.format ?? '') || typeof meta.size !== 'number'
    || typeof meta.etag !== 'string' || !/^"[^"\r\n]+"$/.test(meta.etag)
    || meta.canRead !== true || typeof meta.canUpdate !== 'boolean'
    || (meta.canSaveAs !== undefined && typeof meta.canSaveAs !== 'boolean')) {
    throw new FileApiError(0, 'invalid_response')
  }
  return meta as FileMeta
}

function apiError(error: unknown): never {
  if (error instanceof FileApiError) throw error
  if (isAxiosError(error)) {
    throw new FileApiError(error.response?.status ?? 0, error.response?.data?.code ?? 'request_failed')
  }
  throw new FileApiError(0, 'request_failed')
}

export class NextcloudFileClient {
  private url(part: string): string {
    return generateUrl('/apps/nc-rhwp-editor/api/files/{fileId}/{part}', { fileId: this.fileId, part })
  }
  constructor(private fileId: number) {}

  useFile(fileId: number): void { this.fileId = fileId }

  async browse(folderId?: number, search = '', offset = 0): Promise<FolderListing> {
    try {
      const { data } = await axios.get<FolderListing>(generateUrl('/apps/nc-rhwp-editor/api/folders'), {
        params: { fileId: this.fileId, folderId, search, offset },
      })
      if (!data || !Number.isSafeInteger(data.id) || data.id <= 0 || typeof data.path !== 'string'
        || (data.parentId !== null && (!Number.isSafeInteger(data.parentId) || data.parentId <= 0))
        || typeof data.canCreate !== 'boolean' || !Array.isArray(data.entries)
        || !Number.isSafeInteger(data.total) || !Number.isSafeInteger(data.offset)
        || data.total < 0 || data.offset < 0 || data.entries.some(entry => !Number.isSafeInteger(entry.id) || entry.id <= 0
          || typeof entry.name !== 'string' || typeof entry.canUpdate !== 'boolean' || !['folder', 'file'].includes(entry.type))) {
        throw new FileApiError(0, 'invalid_response')
      }
      return data
    } catch (error) { return apiError(error) }
  }

  async target(name: string, folderId?: number): Promise<FileMeta | undefined> {
    try {
      const { data } = await axios.get(this.url('target'), { params: { name, folderId } })
      if (data?.exists === false) return
      if (data?.exists !== true || !Number.isSafeInteger(data.meta?.fileId) || data.meta.fileId <= 0) throw new FileApiError(0, 'invalid_response')
      return metadata(data.meta, data.meta.fileId)
    } catch (error) { return apiError(error) }
  }

  async saveAs(bytes: Uint8Array, name: string, folderId?: number, overwrite?: FileMeta): Promise<FileMeta> {
    try {
      const response = await axios.put(this.url('copy'), bytes, {
        params: { name, folderId, overwriteId: overwrite?.fileId }, headers: { 'Content-Type': 'application/octet-stream',
          ...(overwrite ? { 'If-Match': overwrite.etag } : { 'If-None-Match': '*' }) },
      })
      const id = response.data?.fileId
      if (response.status !== (overwrite ? 200 : 201) || !Number.isSafeInteger(id) || id <= 0) throw new FileApiError(0, 'invalid_save_response')
      const saved = metadata(response.data, id)
      if (overwrite && saved.fileId !== overwrite.fileId) throw new FileApiError(0, 'invalid_save_response')
      if (response.headers.etag !== saved.etag) throw new FileApiError(0, 'invalid_save_response')
      return saved
    } catch (error) { return apiError(error) }
  }

  async open(): Promise<{ meta: FileMeta; content: ArrayBuffer }> {
    try {
      const meta = metadata((await axios.get(this.url('meta'))).data, this.fileId)
      const response = await axios.get<ArrayBuffer>(this.url('content'), { responseType: 'arraybuffer' })
      // 메타와 바이트가 서로 다른 revision이면 오래된 메타로 열지 않는다.
      if (response.headers.etag !== meta.etag) throw new FileApiError(412, 'open_conflict')
      return { meta, content: response.data }
    } catch (error) { return apiError(error) }
  }

  async save(bytes: Uint8Array, previous: FileMeta): Promise<FileMeta> {
    try {
      const response = await axios.put(this.url('content'), bytes, {
        headers: { 'Content-Type': 'application/octet-stream', 'If-Match': previous.etag },
        // 응답 유실은 결과 불명으로 취급하고 이전 ETag를 유지한다.
        timeout: 120_000,
      })
      const next = metadata(response.data, this.fileId)
      if (response.status !== 200 || response.headers.etag !== next.etag || next.format !== previous.format) {
        throw new FileApiError(0, 'invalid_save_response')
      }
      return next
    } catch (error) { return apiError(error) }
  }
}
