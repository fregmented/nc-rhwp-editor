// 고정 업스트림을 변경하지 않고 자체 호스팅 빌드에만 최소 API를 추가한다.
import { resolve } from 'node:path'
export function studioSafety(code) {
  const anchor = '(window as any).rhwpStudio = {'
  if (!code.includes(anchor)) throw new Error('RHWP host API 계약 변경')
  const scheduleAnchor = 'function autosaveScheduleFromUserSettings(): AutosaveScheduleSettings {'
  if (!code.includes(scheduleAnchor)) throw new Error('RHWP 초안 설정 계약 변경')
  const scoped = code.replace(scheduleAnchor, `${scheduleAnchor}
  if (new URLSearchParams(location.search).get('chrome') === 'embed') return { recoveryEnabled: false, idleEnabled: false, recoveryIntervalMs: 600000, idleDelayMs: 30000 };`)
  return `import { HwpDocument as NextcloudVerificationDocument } from '@wasm/rhwp.js';
import { assertStructurePreserved } from ${JSON.stringify(resolve('tools/document-structure.mjs').replaceAll('\\', '/'))};\n` + scoped.replace(anchor, `${anchor}
  nextcloudSafety: {
    version: 1,
    isDirty: () => documentState.isDirty(),
    markDirty: () => documentState.markDirty('nextcloud-draft-restored'),
    export: (format: string) => {
      if (wasm.requiresPasswordForSave) throw new Error('보호 문서는 원본 저장을 지원하지 않습니다.');
      if (format !== 'hwp' && format !== 'hwpx') throw new Error('지원하지 않는 형식');
      const artifact = format === 'hwp' ? wasm.exportHwpWithReport() : wasm.exportHwpxWithReport();
      const reloaded = new NextcloudVerificationDocument(artifact.bytes);
      try { assertStructurePreserved(wasm.borrowDocumentHandle(), reloaded); }
      finally { reloaded.free(); }
      const verification = format === 'hwp' ? JSON.parse(wasm.exportHwpVerify()) : null;
      return { ...artifact, verification };
    },
    subscribe: (listener: (dirty: boolean) => void) => {
      const handler = (change: { dirty: boolean }) => listener(change.dirty);
      return eventBus.on('document-dirty-changed', handler);
    },
  },`)
}
