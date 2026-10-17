import { randomBytes } from 'node:crypto'
import { writeFileSync, existsSync } from 'node:fs'

if (!existsSync('.env')) {
  writeFileSync('.env', `P0_ADMIN_PASSWORD=${randomBytes(24).toString('hex')}\nP0_USER_PASSWORD=${randomBytes(24).toString('hex')}\n`, { mode: 0o600, flag: 'wx' })
}
console.log('로컬 전용 .env 준비 완료 (값 출력 생략)')
