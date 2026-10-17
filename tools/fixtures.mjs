import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

// 사용자 문서의 본문을 읽거나 기록하지 않는다. 원본 무결성 식별 정보만 로컬에 기록한다.
const entries = readdirSync('test_samples').filter(name => /\.(hwp|hwpx)$/i.test(name)).sort().map(name => {
  const data = readFileSync(`test_samples/${name}`)
  return { name, format: name.split('.').pop().toLowerCase(), bytes: data.length,
    sha256: createHash('sha256').update(data).digest('hex'),
    redistribution: 'unverified-private', roundtrip: 'NOT RUN' }
})
mkdirSync('tests/fixtures', { recursive: true })
const path = 'tests/fixtures/private-manifest.json'
if (process.argv.includes('--check')) {
  if (JSON.stringify(JSON.parse(readFileSync(path, 'utf8'))) !== JSON.stringify(entries)) {
    throw new Error('샘플 원본/목록이 변경됨')
  }
} else {
  writeFileSync(path, JSON.stringify(entries, null, 2) + '\n')
}
console.log(`로컬 전용 샘플 ${entries.length}개: 원본 SHA-256 ${process.argv.includes('--check') ? '검증' : '기록'}`)
