import { resolve } from 'node:path'
import { studioSafety } from './studio-safety.mjs'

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
    } },
    transform(code, id) {
      if (id.endsWith('/src/main.ts')) return studioSafety(code)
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
