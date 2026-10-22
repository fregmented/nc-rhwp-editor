import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
export function verifyCleanUpstream(root) {
  const git = args => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
  const dirty = git(['status', '--porcelain', '--untracked-files=all'])
  const inputs = git(['ls-files', '--others', '--', 'src', 'crates', 'bindings', 'vendor',
    'npm/editor', 'rhwp-studio/src', 'rhwp-studio/public', 'rhwp-shared', 'scripts', 'tools',
    'typescript', 'rhwp-studio/index.html', 'build.rs', '.cargo'])
  const extras = inputs.split('\n').filter(Boolean).filter(path => {
    if (!['rhwp-studio/public/rhwp.js', 'rhwp-studio/public/rhwp_bg.wasm'].includes(path)) return true
    return !readFileSync(`${root}/${path}`).equals(readFileSync(`${root}/pkg/${path.split('/').at(-1)}`))
  })
  if (dirty || extras.length) throw new Error('업스트림 전체 빌드 입력이 깨끗하지 않습니다: ' + [dirty, ...extras].filter(Boolean).join('\n'))
}
