import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { verifyCleanUpstream } from './upstream-inputs.mjs'

const root = '.upstream/build-source'
const revision = '1a76570e833917d15817415a53c09ad61ab3203f'
const files = ['Cargo.lock', 'Cargo.toml', 'rust-toolchain.toml',
  'rhwp-studio/package-lock.json', 'rhwp-studio/package.json', 'rhwp-studio/vite.config.ts',
  'npm/editor/package.json', 'npm/editor/index.js', 'npm/editor/index.d.ts',
  'npm/editor/transport.js', 'npm/editor/document-agent-contract.js',
  'LICENSE', 'THIRD_PARTY_LICENSES.md', 'saved/blank2010.hwp',
  'rhwp-studio/index.html', 'rhwp-studio/src/core/font-loader.ts',
  'rhwp-studio/src/main.ts', 'rhwp-studio/src/core/wasm-bridge.ts',
  'rhwp-studio/src/core/document-dirty-state.ts', 'rhwp-studio/src/core/event-bus.ts',
  'rhwp-studio/src/core/export-content-loss.ts',
  'ttfs/opensource/NotoSansKR-OFL.txt',
  'ttfs/redistributable/happiness-sans/HapinessSans_License.pdf',
  ...readdirSync(`${root}/assets/fonts`).sort().map(name => `assets/fonts/${name}`)]
const actual = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
if (actual !== revision) throw new Error(`업스트림 HEAD 불일치: ${actual}`)
// 선택 해시 외의 Rust/Studio 입력 변경도 거절한다. staged 변경과 새 입력도 포함한다.
verifyCleanUpstream(root)
const hashes = Object.fromEntries(files.map(path => [path,
  createHash('sha256').update(readFileSync(`${root}/${path}`)).digest('hex')]))
const lockPath = 'upstream.lock.json'
if (process.argv[2] === 'record') {
  writeFileSync(lockPath, JSON.stringify({ repository: 'https://github.com/edwardkim/rhwp',
    revision, sdk: '0.8.7', studio: '0.8.7', wasm: '0.8.7',
    rust: '1.93.1', wasmPack: '0.15.0', files: hashes }, null, 2) + '\n')
} else {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  if (lock.revision !== actual || JSON.stringify(lock.files) !== JSON.stringify(hashes)) {
    throw new Error('업스트림 소스/lockfile SHA-256 불일치')
  }
}
console.log(`RHWP ${actual}: ${files.length}개 SHA-256 확인`)
