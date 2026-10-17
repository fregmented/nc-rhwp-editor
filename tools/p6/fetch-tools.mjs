import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const url = 'https://github.com/phpstan/phpstan/releases/download/2.1.32/phpstan.phar'
const response = await fetch(url)
if (!response.ok) throw new Error(`PHPStan 다운로드 ${response.status}`)
const bytes = Buffer.from(await response.arrayBuffer())
if (createHash('sha256').update(bytes).digest('hex') !== '14a4a22c51c88d00370e0c43d0d2b4f5d31f46a1e38d692bca1f803096d1a625') throw new Error('PHPStan SHA-256 불일치')
mkdirSync('.upstream/p6-tools', { recursive: true })
writeFileSync('.upstream/p6-tools/phpstan.phar', bytes)
