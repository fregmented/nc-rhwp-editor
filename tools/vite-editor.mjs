import { resolve } from 'node:path'
export default {
  build: {
    outDir: 'js', emptyOutDir: false,
    lib: { entry: resolve('src/editor-entry.ts'), formats: ['es'], fileName: () => 'editor.js' },
  },
}
