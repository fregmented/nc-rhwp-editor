import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { inputManifest } from './test-evidence.mjs'
const source = files => Object.fromEntries(Object.entries(files).filter(([path]) => !/^js\//.test(path) && path !== 'templates/studio.php'))
const before = source(inputManifest())
mkdirSync('artifacts', { recursive: true })
rmSync('artifacts/tested-build.json', { force: true })
execFileSync(process.execPath, ['tools/upstream.mjs', 'verify'], { stdio: 'inherit' })
execFileSync('npm', ['run', 'lint'], { stdio: 'inherit' })
execFileSync('npm', ['run', 'test:unit'], { stdio: 'inherit' })
execFileSync('sh', ['-c', 'node --test tests/release/*.test.mjs'], { stdio: 'inherit' })
const vite = '.upstream/build-source/rhwp-studio/node_modules/vite/bin/vite.js'
for (const config of ['studio', 'editor', 'files']) {
  execFileSync(process.execPath, [vite, 'build', '--config', `tools/vite-${config}.mjs`], { stdio: 'inherit' })
  if (config === 'studio') execFileSync(process.execPath, ['tools/package-studio.mjs'], { stdio: 'inherit' })
}
const files = inputManifest()
assert.deepEqual(source(files), before, '빌드 도중 소스 변경')
writeFileSync('artifacts/tested-build.json', JSON.stringify({ version: 1, buildId: randomUUID(), files }, null, 2) + '\n')
console.log('PASS: 재빌드 산출물과 소스 해시 결합')
