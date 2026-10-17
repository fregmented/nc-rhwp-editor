// 최초 고지 수집용. 저장된 고지와 SHA-256은 저장소에서 검토·고정한다.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const sources = [
  ...['notosanskr', 'notoserifkr', 'nanumgothic', 'nanummyeongjo', 'gowunbatang', 'gowundodum', 'nanumgothiccoding'].map(name => [name, `https://raw.githubusercontent.com/google/fonts/main/ofl/${name}/OFL.txt`]),
  ['pretendard', 'https://raw.githubusercontent.com/orioncactus/pretendard/main/LICENSE'],
  ['d2coding', 'https://raw.githubusercontent.com/naver/d2-coding-font/master/LICENSE.md'],
  ['spoqa', 'https://raw.githubusercontent.com/spoqa/spoqa-han-sans/master/LICENSE'],
  ['latin-modern-math', 'https://www.gust.org.pl/projects/e-foundry/licenses/GUST-FONT-LICENSE.txt'],
]
mkdirSync('licenses/fonts', { recursive: true })
const records = []
for (const [name, url] of sources) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const bytes = Buffer.from(await response.arrayBuffer())
    if (!/license/i.test(bytes.toString()) || /<html/i.test(bytes.toString())) throw new Error('라이선스 원문 아님')
    writeFileSync(`licenses/fonts/${name}.txt`, bytes)
    records.push({ name, url, sha256: createHash('sha256').update(bytes).digest('hex') })
    console.log(`PASS: ${name}`)
  } catch (error) { records.push({ name, url, error: error.message }); console.log(`미확보: ${name}: ${error.message}`) }
}
try {
  const base = 'https://fonts.cafe24.com/'
  const html = await (await fetch(base)).text()
  const path = [...html.matchAll(/<script[^>]+src="([^"]+)/g)].map(match => match[1]).find(path => path.includes('optimizer_user.php'))
  if (!path) throw new Error('공식 라이선스 안내 script 경로 없음')
  const scriptUrl = new URL(path, base).href
  const script = await (await fetch(scriptUrl)).text()
  const section = script.slice(script.indexOf('showLicenseInfo() {'))
  const match = section.match(/alert\('((?:\\.|[^'\\])*)'\)/)
  if (!match) throw new Error('공식 안내 원문 없음')
  const policy = match[1].replaceAll('\\n', '\n').replaceAll("\\'", "'")
  if (!policy.includes('OFL') || !policy.includes('재배포') || !policy.includes('소프트웨어')) throw new Error('공식 정책 계약 변경')
  const metadata = JSON.parse(readFileSync('licenses/fonts/cafe24-font-metadata.json'))
  const copyright = metadata.map(record => `${record.font}\n${record.names['0'].join('\n')}`).join('\n\n')
  const ofl = readFileSync('licenses/fonts/d2coding.txt', 'utf8')
  const at = ofl.indexOf('SIL OPEN FONT LICENSE')
  if (at < 0) throw new Error('SIL OFL 원문 누락')
  const bytes = Buffer.from(`${copyright}\n\n공식 배포 정책 (${base})\n${policy}\n\n${ofl.slice(at)}`)
  writeFileSync('licenses/fonts/cafe24.txt', bytes)
  records.push({ name: 'cafe24', url: base, policyScript: scriptUrl, sourceFonts: metadata.map(({ font, sha256 }) => ({ font, sha256 })), sha256: createHash('sha256').update(bytes).digest('hex') })
  console.log('PASS: cafe24 원 저작권·공식 배포 정책·OFL 원문')
} catch (error) { records.push({ name: 'cafe24', error: error.message }); console.log(`미확보: cafe24: ${error.message}`) }
writeFileSync('licenses/fonts/sources.json', JSON.stringify(records, null, 2) + '\n')
