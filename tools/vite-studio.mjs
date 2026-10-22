import { resolve } from 'node:path'
import { studioSafety } from './studio-safety.mjs'
import { selectFontFace } from './font-selection.mjs'

const root = resolve('.upstream/build-source/rhwp-studio')
export default {
  root,
  base: './',
  publicDir: false,
  define: {
    __APP_VERSION__: JSON.stringify('0.8.7'),
    __RHWP_DISABLE_EXTERNAL_WEBFONTS__: 'true',
    __RHWP_HWPCTRL__: 'false',
  },
  resolve: { alias: {
    '@': resolve(root, 'src'),
    '@wasm': resolve(root, '../pkg'),
  } },
  plugins: [{
    name: 'nextcloud-studio',
    enforce: 'pre',
    transformIndexHtml: { order: 'pre', handler(html) {
      // PWA plugin과 등록 코드를 포함하지 않는 별도 빌드 설정.
      return html.replace(/(src|href)="\//g, '$1="./')
        .replace(/^.*data-cmd="edit:document-history".*\r?\n/gm, '')
    } },
    transform(code, id) {
      if (id.endsWith('/src/main.ts')) return studioSafety(code)
      if (id.endsWith('/src/history/idb-store.ts')) {
        // 자체 호스팅에서는 계정 구분 없는 레거시 저장소를 읽거나 쓰지 않는다.
        // 기존 데이터는 자동 삭제하지 않고 접근을 차단한다(관리자 정리 대상).
        const anchor = 'async function withDb<T>('
        if (!code.includes(anchor)) throw new Error('RHWP 이력 저장소 계약 변경')
        return code.replace('function openDb(): Promise<IDBDatabase | null> {',
          'function openDb(): Promise<IDBDatabase | null> { throw new Error("Nextcloud에서는 브라우저 문서 이력을 사용할 수 없습니다.");')
          .replace('export async function getHistoryPayload(id: string): Promise<HistoryPayload | null> {',
            'export async function getHistoryPayload(id: string): Promise<HistoryPayload | null> { return null;')
      }
      if (id.endsWith('/src/command/commands/edit.ts')) {
        if (!code.trimEnd().endsWith('];')) throw new Error('RHWP 이력 명령 계약 변경')
        return code + "\nconst historyIndex = editCommands.findIndex(command => command.id === 'edit:document-history');\nif (historyIndex >= 0) editCommands.splice(historyIndex, 1);"
      }
      if (id.endsWith('/src/command/shortcut-map.ts')) {
        if (!code.includes("'edit:document-history'")) throw new Error('RHWP 이력 단축키 계약 변경')
        return code.replace(/^.*'edit:document-history'.*\r?\n/gm, '')
      }
      if (id.endsWith('/src/core/local-fonts.ts')) {
        const anchor = 'async function readSfntFontNames('
        const fallback = 'const candidates = hostLookup.aliases.get(target) ?? [];'
        if (!code.includes(anchor) || !code.includes(fallback)) throw new Error('RHWP 로컬 글꼴 계약 변경')
        const start = code.indexOf('  const styled = candidates.filter', code.indexOf('export function resolveRendererLocalFont'))
        const end = code.indexOf('\n}', start)
        if (start < 0 || end < 0) throw new Error('RHWP 글꼴 선택 계약 변경')
        return (code.slice(0, start) + `  return (${selectFontFace.toString()})(candidates, style);` + code.slice(end))
          .replace(anchor, 'export ' + anchor).replace(fallback, `${fallback}
  if (candidates.length === 0) return resolveLocalFont(name);`)
      }
      if (id.endsWith('/src/command/print-pages.ts')) {
        const anchor = 'doc.head.appendChild(style);'
        if (!code.includes(anchor)) throw new Error('RHWP 인쇄 글꼴 계약 변경')
        return code.replace(anchor, `${anchor}
  // 별도 인쇄 document에서도 자체 호스팅 글꼴과 동일한 별칭을 사용한다.
  for (const id of ['rhwp-web-font-faces', 'nc-local-font-faces']) {
    const fonts = document.getElementById(id);
    if (fonts) doc.head.appendChild(doc.importNode(fonts, true));
  }`)
      }
      if (id.endsWith('/src/command/print-surface.ts')) {
        const anchor = 'windowLike.requestAnimationFrame(() => resolve());'
        const urlAnchor = 'return new URL(surfacePath, baseUrl).href;'
        if (!code.includes(anchor) || !code.includes('await fontSet.ready;') || !code.includes(urlAnchor)) throw new Error('RHWP 인쇄 준비 계약 변경')
        return code.replace(urlAnchor, `const hosted = document.querySelector('meta[name="rhwp-print-surface"]')?.getAttribute('content');
  return new URL(surfacePath === DEFAULT_PRINT_SURFACE_PATH && hosted ? hosted : surfacePath, baseUrl).href;`).replace('await fontSet.ready;', `await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        window.clearTimeout(deadline); window.clearInterval(closed);
        if (error) reject(error); else resolve();
      };
      const deadline = window.setTimeout(() => finish(new Error('인쇄 글꼴 준비 시간이 초과되었습니다.')), 10000);
      const closed = window.setInterval(() => {
        if (surface.window.closed) finish(new Error('인쇄 미리보기가 닫혔습니다.'));
      }, 100);
      fontSet.ready.then(() => finish(), error => finish(error));
    });`).replace(anchor, `// 닫힌/백그라운드 미리보기에서는 rAF가 영원히 오지 않을 수 있다.
    const fallback = window.setTimeout(() => resolve(), 250);
    windowLike.requestAnimationFrame(() => { window.clearTimeout(fallback); resolve(); });`)
      }
      if (!id.endsWith('/src/core/font-loader.ts')) return
      const original = 'const FONT_LIST: readonly FontEntry[] = FONT_RULE_WEBFONT_ENTRIES;'
      if (!code.includes(original)) throw new Error('RHWP font-loader 계약 변경')
      return code.replace(original, `const FONT_LIST: readonly FontEntry[] = FONT_RULE_WEBFONT_ENTRIES.map(entry => {
        // CDN 전용 기본 서체는 배포 가능한 Noto로 명시적으로 대체한다.
        const fallback = /^함초[롬롱]바탕$/.test(entry.name) ? 'NotoSerifKR-Regular.woff2'
          : /^함초[롬롱]돋움$/.test(entry.name) ? 'NotoSansKR-Regular.woff2' : null;
        const file = fallback ? 'fonts/' + fallback : entry.file;
        return { ...entry, format: fallback ? 'woff2' : entry.format,
          file: file.startsWith('fonts/')
            ? new URL(file, new URL((document.querySelector('meta[name="rhwp-assets"]') as HTMLMetaElement).content, location.href)).pathname
            : file };
      });`)
    },
  }],
  build: { outDir: resolve('js/studio'), emptyOutDir: true },
}
