import axios, { isAxiosError } from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'

export type DocumentFormat = 'hwp' | 'hwpx'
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

  async saveAs(bytes: Uint8Array, name: string): Promise<FileMeta> {
    try {
      const response = await axios.put(this.url('copy'), bytes, {
        params: { name }, headers: { 'Content-Type': 'application/octet-stream', 'If-None-Match': '*' },
      })
      const id = response.data?.fileId
      if (response.status !== 201 || !Number.isSafeInteger(id) || id <= 0) throw new FileApiError(0, 'invalid_save_response')
      const saved = metadata(response.data, id)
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
