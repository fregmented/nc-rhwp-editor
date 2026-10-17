import type { DocumentFormat } from '../api/nextcloud-file-client.js'

export class UnsafeExportError extends Error {}

// 보고서를 확인할 수 없으면 원본 업로드를 허용하지 않는다.
export function checkedExport(value: unknown, format: DocumentFormat): Uint8Array {
  const artifact = value as { bytes?: Uint8Array; contentLoss?: { schemaVersion?: number; outputFormat?: string; count?: number; losses?: unknown[] }; verification?: { recovered?: boolean; bytesLen?: number; pageCountBefore?: number; pageCountAfter?: number } } | null
  const report = artifact?.contentLoss
  if (!artifact?.bytes || !ArrayBuffer.isView(artifact.bytes) || Object.prototype.toString.call(artifact.bytes) !== '[object Uint8Array]' || artifact.bytes.byteLength === 0
    || report?.schemaVersion !== 1 || report.outputFormat !== format
    || !Number.isSafeInteger(report.count) || !Array.isArray(report.losses) || report.count !== report.losses.length) {
    throw new UnsafeExportError('저장 안전성 보고서를 확인할 수 없어 원본 저장을 차단했습니다.')
  }
  if (report.count !== 0) throw new UnsafeExportError(`내용 손실 ${report.count}건을 감지해 원본 저장을 차단했습니다. 원본을 유지하고 편집 사본을 다운로드하세요.`)
  if (format === 'hwp') {
    const verify = artifact.verification
    if (verify?.recovered !== true || !Number.isSafeInteger(verify.bytesLen) || verify.bytesLen! <= 0
      || !Number.isSafeInteger(verify.pageCountBefore) || verify.pageCountBefore! < 1
      || verify.pageCountBefore !== verify.pageCountAfter) {
      throw new UnsafeExportError('HWP 자기 재로드 검증에 실패해 원본 저장을 차단했습니다.')
    }
  }
  return new Uint8Array(artifact.bytes)
}
