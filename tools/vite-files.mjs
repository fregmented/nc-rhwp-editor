import { resolve } from 'node:path'
export default {
  build: {
    outDir: 'js', emptyOutDir: false,
    lib: { entry: resolve('src/files-actions.ts'), formats: ['iife'], name: 'RhwpFiles', fileName: () => 'files.js' },
  },
}
