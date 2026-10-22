import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifyCleanUpstream } from '../../tools/upstream-inputs.mjs'
test('선택 lock 목록 밖 추적 변경·staged 변경·무시된 새 소스를 차단한다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rhwp-upstream-'))
  const git = args => execFileSync('git', ['-C', directory, ...args], { stdio: 'ignore' })
  try {
    mkdirSync(join(directory, 'src'))
    writeFileSync(join(directory, 'src/other.rs'), 'original')
    writeFileSync(join(directory, '.gitignore'), 'src/ignored.rs\n')
    git(['init']); git(['add', '.']); git(['-c','user.name=Test','-c','user.email=test@example.invalid','commit','-m','fixture'])
    verifyCleanUpstream(directory)
    writeFileSync(join(directory, 'src/other.rs'), 'changed')
    assert.throws(() => verifyCleanUpstream(directory), /깨끗하지/)
    git(['add', '.'])
    assert.throws(() => verifyCleanUpstream(directory), /깨끗하지/)
    git(['restore','--source=HEAD','--staged','--worktree','.'])
    writeFileSync(join(directory, 'src/ignored.rs'), 'injected')
    assert.throws(() => verifyCleanUpstream(directory), /ignored.rs/)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})
