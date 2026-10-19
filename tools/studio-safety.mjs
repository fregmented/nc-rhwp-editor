// 고정 업스트림을 변경하지 않고 자체 호스팅 빌드에만 최소 API를 추가한다.
import { resolve } from 'node:path'
export function studioSafety(code) {
  const anchor = '(window as any).rhwpStudio = {'
  if (!code.includes(anchor)) throw new Error('RHWP host API 계약 변경')
  const scheduleAnchor = 'function autosaveScheduleFromUserSettings(): AutosaveScheduleSettings {'
  if (!code.includes(scheduleAnchor)) throw new Error('RHWP 초안 설정 계약 변경')
  const scoped = code.replace(scheduleAnchor, `${scheduleAnchor}
  if (new URLSearchParams(location.search).get('chrome') === 'embed') return { recoveryEnabled: false, idleEnabled: false, recoveryIntervalMs: 600000, idleDelayMs: 30000 };`)
  return `import { createNextcloudFonts } from ${JSON.stringify(resolve('tools/studio-fonts.mjs').replaceAll('\\', '/'))};
import { buildHtmlExportFile as nextcloudDocFile } from '@/command/export-html';
import { HwpDocument as NextcloudVerificationDocument } from '@wasm/rhwp.js';
import { assertStructurePreserved } from ${JSON.stringify(resolve('tools/document-structure.mjs').replaceAll('\\', '/'))};\n` + scoped.replace(anchor, `${anchor}
  nextcloudFonts: createNextcloudFonts({
    documentFonts: () => wasm.pageCount ? wasm.getDocumentInfo().fontsUsed ?? currentDocumentFonts : currentDocumentFonts,
    changed: (fonts: string[]) => {
      const select = document.querySelector<HTMLSelectElement>('#font-name');
      const previous = select?.value;
      toolbar?.initFontDropdown(fonts);
      if (select && previous && [...select.options].some(option => option.value === previous)) select.value = previous;
      eventBus.emit('local-fonts-changed', { fonts, source: 'nextcloud' });
    },
  }),
  nextcloudSafety: {
    version: 1,
    output: async (kind: string, name: string) => {
      const input = commandServices.getInputHandler();
      input?.flushDeferredPaginationIfNeeded('nextcloud-output');
      if (input?.hasDeferredPaginationPending()) throw new Error('페이지 계산을 완료하지 못했습니다.');
      if (!wasm.pageCount) throw new Error('출력할 페이지가 없습니다.');
      if (kind === 'doc') {
        const file = nextcloudDocFile(wasm, 'doc', name);
        return new Blob([file.content], { type: file.mimeType });
      }
      if (kind === 'thumbnail') {
        await document.fonts.ready;
        const canvas = document.createElement('canvas');
        const page = wasm.getPageInfo(0);
        if (!(page.width > 0 && page.height > 0)) throw new Error('쪽 크기가 올바르지 않습니다.');
        const scale = Math.min(1, 320 / Math.max(page.width, page.height));
        try {
          wasm.renderPageToCanvas(0, canvas, scale);
          return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('썸네일 생성 실패')), 'image/png'));
        } finally { canvas.width = canvas.height = 0; }
      }
      const id = kind === 'pdf' ? 'file:print-to-pdf' : kind === 'print' ? 'file:print' : null;
      const command = fileCommands.find(command => command.id === id);
      if (!command) throw new Error('지원하지 않는 출력 작업');
      await command.execute(commandServices);
      return null;
    },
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
