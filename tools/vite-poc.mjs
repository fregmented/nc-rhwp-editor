import { resolve } from 'node:path'
export default {
  build: {
    outDir: 'js', emptyOutDir: false,
    lib: { entry: resolve('src/poc-entry.ts'), formats: ['es'], fileName: () => 'poc.js' },
  },
}
