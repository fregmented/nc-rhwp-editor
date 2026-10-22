import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, lstatSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, relative, join } from 'node:path'
import { verifyNoticeSources } from './p6/verify-notices.mjs'
import { verifyReleaseEvidence } from './test-evidence.mjs'

const noticeAudit = verifyNoticeSources()
const provisional = process.argv.includes('--provisional')
const testedBuildId = provisional ? null : verifyReleaseEvidence()
let sourceIdentity
if (existsSync('.git')) {
  sourceIdentity = { sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceDirty: execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() !== '' }
} else {
  sourceIdentity = JSON.parse(readFileSync('SOURCE-VERSION.json'))
  if (!/^[a-f0-9]{40}$/.test(sourceIdentity.sourceCommit) || typeof sourceIdentity.sourceDirty !== 'boolean') throw new Error('대응 소스 버전 정보가 올바르지 않습니다.')
}

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const pkg = JSON.parse(readFileSync('package.json'))
for (const record of JSON.parse(readFileSync('licenses/fonts/sources.json'))) {
  if (record.sha256 && sha(readFileSync(`licenses/fonts/${record.name}.txt`)) !== record.sha256) throw new Error(`폰트 고지 무결성 불일치: ${record.name}`)
}
const info = readFileSync('appinfo/info.xml', 'utf8')
if (!info.includes(`<id>${pkg.name}</id>`) || !info.includes(`<version>${pkg.version}</version>`)) throw new Error('앱 ID/버전 불일치')
if (pkg.license !== 'MIT' || JSON.parse(readFileSync('composer.json')).license !== pkg.license || !info.includes('<licence>mit</licence>')) throw new Error('앱 MIT 라이선스 선언 불일치')
// 전체 Studio 재빌드 없이도 최종 앱 라이선스를 번들에 동기화한다.
mkdirSync('js/studio/licenses', { recursive: true })
rmSync('js/studio/licenses/APP-AGPL.txt', { force: true })
cpSync('LICENSE', 'js/studio/licenses/APP-MIT.txt')
for (const path of ['js/editor.js', 'js/files.js', 'templates/studio.php', 'js/studio/assets', 'artifacts/p6-cargo-metadata.json']) {
  if (!existsSync(path)) throw new Error(`패키지 입력 누락: ${path}`)
}
// 수천 개 고지 파일의 임시 배치는 컨테이너 디스크에 두고 완성된 산출물만 공유 폴더로 쓴다.
const root = mkdtempSync(join(tmpdir(), `nc-rhwp-package-${pkg.version}-`))
const app = `${root}/${pkg.name}`
const sourceRoot = `${root}/corresponding-source`
// 이전 후보와 섞지 않고 새 임시 디렉터리를 사용한다. 기존 폴더는 자동 삭제하지 않는다.
mkdirSync(app, { recursive: true })
for (const path of ['appinfo', 'lib', 'templates', 'css', 'js', 'licenses', 'docs', 'LICENSE', 'README.md', 'AGENT.md', 'PLAN.md', 'composer.json', 'upstream.lock.json']) cpSync(path, `${app}/${path}`, { recursive: true })
for (const path of ['.github', 'appinfo', 'lib', 'templates', 'css', 'src', 'tools', 'tests', 'docs', 'licenses', 'LICENSE', 'README.md', 'AGENT.md', 'PLAN.md', 'composer.json', 'upstream.lock.json', 'package.json', 'package-lock.json', 'tsconfig.json', 'compose.yaml', 'compose.p1.yaml', 'compose.p6.yaml', 'compose.p7.yaml']) cpSync(path, `${sourceRoot}/${path}`, { recursive: true, filter: path => !path.replaceAll('\\', '/').split('/').includes('node_modules') && !path.endsWith('private-manifest.json') })
// 시험/빌드용 PHP를 웹 루트에서 실행 가능한 경로로 배포하지 않는다.
writeFileSync(`${sourceRoot}/SOURCE-VERSION.json`, JSON.stringify(sourceIdentity, null, 2) + '\n')
execFileSync('tar', ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '-czf', `${app}/SOURCE.tar.gz`, '-C', sourceRoot, '.'])
writeFileSync(`${app}/SOURCE.md`, '# 대응 소스와 빌드\n\n앱 대응 소스·빌드 스크립트·lockfile·시험 코드는 SOURCE.tar.gz에 있다.\n웹 루트 밖의 새 작업 디렉터리에 압축을 풀고 README의 고정 업스트림 확보 및 Docker 빌드 절차를 따른다.\n비공개 문서와 환경 파일은 포함하지 않는다. 공개 fixture는 tools/public-fixtures.mjs와 tools/p5-corpus.mjs로 재생성한다.\n서드파티 정확 버전·소스와 라이선스는 lockfile, SBOM.cdx.json, licenses/를 참조한다.\n후보 패키지이며 RELEASE-STATUS.json과 docs/P6-release-checklist.md의 배포 상태를 먼저 확인한다.\n')
let components = []
const missing = []
const sdk = JSON.parse(readFileSync('.upstream/build-source/npm/editor/package.json'))
components.push({ type: 'library', name: sdk.name, version: sdk.version, 'bom-ref': `npm:sdk:${sdk.name}@${sdk.version}`, purl: `pkg:npm/%40rhwp/editor@${sdk.version}`, scope: 'required', licenses: [{ license: { id: 'MIT' } }], properties: [{ name: 'rhwp:notice-files', value: 'licenses/RHWP-MIT.txt' }, { name: 'rhwp:source-lockfile', value: 'upstream.lock.json' }] })
const supplemental = existsSync('licenses/dependencies/sources.json') ? JSON.parse(readFileSync('licenses/dependencies/sources.json')) : []
function notices(directory, output, label, workspaceMit = false) {
  const found = []
  if (existsSync(directory)) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!/^(?:(?:third[._-]party[._-])?(?:licen[cs]e|notices?)|copying|copyright|authors|unlicense)([._-]|$)/i.test(entry.name)) continue
      const path = `${directory}/${entry.name}`
      if (entry.isDirectory() || entry.isFile()) {
        mkdirSync(output, { recursive: true }); cpSync(path, `${output}/${entry.name}`, { recursive: true }); found.push(entry.name)
      }
    }
  }
  const record = supplemental.find(record => record.bomRef === label)
  if (record) for (const item of record.files) {
      const bytes = readFileSync(item.file)
      if (sha(bytes) !== item.sha256) throw new Error(`수집 고지 무결성 불일치: ${item.file}`)
      mkdirSync(output, { recursive: true }); cpSync(item.file, `${output}/${item.file.split('/').at(-1)}`); found.push(item.file.split('/').at(-1))
    }
  if (!found.length && workspaceMit) {
      mkdirSync(output, { recursive: true }); cpSync('.upstream/build-source/LICENSE', `${output}/WORKSPACE-MIT.txt`); found.push('WORKSPACE-MIT.txt')
  }
  if (!found.length) missing.push(label)
  return found
}
for (const [group, lockPath] of [['app', 'package-lock.json'], ['studio', '.upstream/build-source/rhwp-studio/package-lock.json']]) {
  const lock = JSON.parse(readFileSync(lockPath))
  for (const [path, record] of Object.entries(lock.packages)) {
    if (!path.includes('node_modules/') || record.link) continue
    const name = record.name ?? path.split('node_modules/').at(-1)
    const id = `npm:${group}:${name}@${record.version}`
    const source = `${dirname(lockPath)}/${path}`
    if (!existsSync(source)) { if (!record.optional) missing.push(`${id}: 설치 경로 없음`); continue }
    const output = `${app}/licenses/npm/${group}/${name}/${record.version}`
    const files = notices(source, output, id)
    components.push({ type: 'library', name, version: record.version, 'bom-ref': id, purl: `pkg:npm/${name.replace('@', '%40')}@${record.version}`, scope: record.dev ? 'optional' : 'required', licenses: [{ license: { name: record.license ?? 'NOASSERTION' } }], properties: [{ name: 'rhwp:notice-files', value: files.join(',') }, { name: 'rhwp:lockfile', value: lockPath }, { name:'rhwp:install-paths',value:path }, { name:'rhwp:integrity',value:record.integrity ?? '' }] })
  }
}
const cargo = JSON.parse(readFileSync('artifacts/p6-cargo-metadata.json'))
for (const item of cargo.packages) {
  const source = dirname(item.manifest_path)
  const id = `cargo:${item.name}@${item.version}`
  const files = notices(source, `${app}/licenses/cargo/${item.name}/${item.version}`, id, item.source === null && item.license === 'MIT')
  components.push({ type: 'library', name: item.name, version: item.version, 'bom-ref': id, purl: `pkg:cargo/${item.name}@${item.version}`, licenses: [{ license: { name: item.license ?? 'NOASSERTION' } }], properties: [{ name: 'rhwp:notice-files', value: files.join(',') }, { name: 'rhwp:scope', value: 'conservative Cargo lock graph; includes native/build dependencies' }] })
}
for (const name of readdirSync('js/studio/fonts').filter(n => n.endsWith('.woff2'))) {
  const families = { NotoSansKR: 'notosanskr', NotoSerifKR: 'notoserifkr', NanumGothicCoding: 'nanumgothiccoding', NanumGothic: 'nanumgothic', NanumMyeongjo: 'nanummyeongjo', GowunBatang: 'gowunbatang', GowunDodum: 'gowundodum', Pretendard: 'pretendard', D2Coding: 'd2coding', SpoqaHanSans: 'spoqa', LatinModernMath: 'latin-modern-math', Cafe24: 'cafe24' }
  const family = Object.keys(families).find(prefix => name.startsWith(prefix))
  const notice = family ? `licenses/fonts/${families[family]}.txt` : name.startsWith('SourceHan') ? 'js/studio/fonts/SourceHanSerifK-OFL.txt' : name.startsWith('Happiness') ? 'js/studio/licenses/HappinessSans-License.pdf' : ''
  if (!notice || !existsSync(`${app}/${notice}`)) missing.push(`font:${name}`)
  components.push({ type: 'file', name, 'bom-ref': `font:${name}`, hashes: [{ alg: 'SHA-256', content: sha(readFileSync(`js/studio/fonts/${name}`)) }], properties: [{ name: 'rhwp:notice-file', value: notice || 'NOASSERTION' }] })
}
const canvas = JSON.parse(readFileSync('licenses/canvaskit/sources.json'))
for (const item of canvas.components) components.push({ type:'library',name:item.name,version:item.version ?? item.revision,'bom-ref':`canvaskit:${item.name}@${item.revision}`,externalReferences:[{type:'vcs',url:item.repository}],properties:[{name:'rhwp:notice-directory',value:item.noticeDirectory ?? `licenses/canvaskit/${item.name==='emscripten-runtime'?'emscripten':item.name}`},{name:'rhwp:scope',value:item.scope}] })
components.push({type:'file',name:'NotoMono-Regular.ttf (CanvasKit 내장)','bom-ref':'font:canvaskit:NotoMono',hashes:[{alg:'SHA-256',content:canvas.embeddedFont.sha256}],properties:[{name:'rhwp:notice-file',value:'licenses/canvaskit/NotoMono-OFL.txt'}]})
// 같은 버전이 중첩 node_modules에 여러 번 설치되어도 CycloneDX bom-ref는 유일해야 한다.
const unique = new Map()
for (const component of components) {
  const previous = unique.get(component['bom-ref'])
  if (!previous) { unique.set(component['bom-ref'],component); continue }
  const property = (c,name) => c.properties.find(p=>p.name===name)
  if (property(previous,'rhwp:integrity')?.value !== property(component,'rhwp:integrity')?.value) throw new Error(`동일 버전 integrity 불일치: ${component['bom-ref']}`)
  const oldLicense=previous.licenses?.[0].license.name,newLicense=component.licenses?.[0].license.name
  if(oldLicense==='NOASSERTION') previous.licenses=component.licenses
  else if(newLicense!=='NOASSERTION' && oldLicense!==newLicense) throw new Error(`동일 버전 라이선스 불일치: ${component['bom-ref']}`)
  if(component.scope==='required') previous.scope='required'
  property(previous,'rhwp:install-paths').value += `\n${property(component,'rhwp:install-paths').value}`
}
components=[...unique.values()]
const blockers = missing.map(label => `개별 고지 미확보: ${label}`)
if(blockers.length) throw new Error(`미확보 고지로 패키징 중단: ${blockers.join('; ')}`)
const sbom = { bomFormat: 'CycloneDX', specVersion: '1.6', version: 1, metadata: { component: { type: 'application', name: pkg.name, version: pkg.version, licenses: [{ license: { id: pkg.license } }] } }, components }
writeFileSync(`${app}/SBOM.cdx.json`, JSON.stringify(sbom, null, 2) + '\n')
writeFileSync(`${app}/RELEASE-STATUS.json`, JSON.stringify({ status: 'candidate-not-for-production', testedBuildId, provisional,
  noticeStatus:'complete-conservative-inventory', noticeAudit, blockers, operationalReview:'docs/P6-release-checklist.md', toolchain: { node: process.version }, ...sourceIdentity }, null, 2) + '\n')
const hashes = {}
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = `${dir}/${entry.name}`
    if (lstatSync(path).isSymbolicLink()) throw new Error(`심볼릭 링크 배포 금지: ${path}`)
    if (entry.isDirectory()) walk(path)
    else {
      const name = relative(app, path).replaceAll('\\', '/')
      if (/\.php$/i.test(name) && !/^(appinfo|lib|templates)\//.test(name)) throw new Error(`실행 가능한 시험/도구 PHP 배포 금지: ${name}`)
      if (/(^|\/)(\.env|\.git|node_modules)(\/|$)/.test(name)) throw new Error(`비배포 경로: ${name}`)
      hashes[name] = sha(readFileSync(path))
    }
  }
}
walk(app)
writeFileSync(`${app}/MANIFEST.sha256`, Object.entries(hashes).map(([path, hash]) => `${hash}  ${path}`).join('\n') + '\n')
cpSync(`${app}/SBOM.cdx.json`, 'artifacts/p6-sbom.cdx.json')
cpSync(`${app}/RELEASE-STATUS.json`, 'artifacts/p6-release-status.json')
cpSync(`${app}/MANIFEST.sha256`, 'artifacts/p6-manifest.sha256')
const archive = `${pkg.name}-${pkg.version}-candidate.tar.gz`
execFileSync('tar', ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '-czf', `artifacts/${archive}`, '-C', root, pkg.name])
writeFileSync(`artifacts/${archive}.sha256`, `${sha(readFileSync(`artifacts/${archive}`))}  ${archive}\n`)
writeFileSync('artifacts/p6-package.json', JSON.stringify({ archive, bytes: lstatSync(`artifacts/${archive}`).size, files: Object.keys(hashes).length, components: components.length, blockers }, null, 2) + '\n')
console.log(JSON.stringify({ archive, files: Object.keys(hashes).length, components: components.length, blockers: blockers.length }))
