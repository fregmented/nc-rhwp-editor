import type { FileMeta } from './api/nextcloud-file-client.js'

export interface Draft {
  id: string
  scope: string
  fileId: number
  name: string
  format: FileMeta['format']
  etag: string
  updated: number
  bytes: Uint8Array
}

/** 사용자·설치 경로·파일·편집 창별 보관. 브라우저 저장 실패를 성공으로 취급하지 않는다. */
export class DraftStore {
  private readonly id: string = crypto.randomUUID?.()
    ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
  constructor(private readonly scope: string) {}

  private async transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('nc-rhwp-drafts-v1', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction('drafts', mode)
        const request = run(tx.objectStore('drafts'))
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('초안 저장 실패'))
      })
    } finally { db.close() }
  }

  async list(fileId: number): Promise<Draft[]> {
    const rows = await this.transaction<Draft[]>('readonly', store => store.getAll())
    const scoped = rows.filter(row => row.scope === this.scope)
    const expired = scoped.filter(row => row.updated < Date.now() - 7 * 86400_000)
    for (const row of expired) await this.remove(row.id)
    return scoped.filter(row => row.fileId === fileId && !expired.includes(row)).sort((a, b) => b.updated - a.updated)
  }

  async save(meta: FileMeta, bytes: Uint8Array): Promise<void> {
    const rows = await this.list(meta.fileId)
    // 창마다 독립 초안을 유지해 동시에 연 창의 복구 내용을 덮어쓰지 않는다.
    await this.transaction('readwrite', store => store.put({ id: this.id, scope: this.scope, fileId: meta.fileId,
      name: meta.name, format: meta.format, etag: meta.etag, updated: Date.now(), bytes }))
    for (const row of rows.filter(row => row.id !== this.id).slice(9)) await this.remove(row.id)
  }

  async remove(id: string = this.id): Promise<void> {
    await this.transaction('readwrite', store => store.delete(id))
  }
}
