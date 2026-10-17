import S3rver from 's3rver'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const objectController = require('s3rver/lib/controllers/object')
const copy = objectController.putObjectCopy
if (!copy.toString().includes("decodeURI(ctx.headers['x-amz-copy-source'])")) throw new Error('S3rver copy 계약 변경')
// 시험 에뮬레이터 3.7.1의 decodeURI는 %3A를 보존해 NC의 urn:oid 키 복사에 실패한다.
// 서명 인증이 끝난 controller 진입에서만 percent-encoded copy source를 정상화한다.
objectController.putObjectCopy = async ctx => {
  const original = ctx.headers['x-amz-copy-source']
  ctx.headers['x-amz-copy-source'] = decodeURIComponent(original)
  try { return await copy(ctx) } finally { ctx.headers['x-amz-copy-source'] = original }
}
mkdirSync('/s3-data', { recursive: true })
await new S3rver({ port: 9000, address: '0.0.0.0', silent: true, vhostBuckets: false, directory: '/s3-data', configureBuckets: [{ name: 'nextcloud' }] }).run()
console.log('P6 S3 호환 시험 서버 준비 (운영 배포용 아님)')
