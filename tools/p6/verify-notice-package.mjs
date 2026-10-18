import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
const sha=b=>createHash('sha256').update(b).digest('hex')
const pkg=JSON.parse(readFileSync('artifacts/p6-package.json'))
assert.match(pkg.archive,/^nc-rhwp-editor-[\d.]+-candidate\.tar\.gz$/)
assert.deepEqual(pkg.blockers,[])
const bytes=readFileSync(`artifacts/${pkg.archive}`)
assert.equal(sha(bytes),readFileSync(`artifacts/${pkg.archive}.sha256`,'utf8').split(' ')[0])
const temp=mkdtempSync(`${tmpdir()}/rhwp-notice-package-`)
execFileSync('tar',['-xzf',`artifacts/${pkg.archive}`,'-C',temp])
const app=`${temp}/nc-rhwp-editor`
const manifest=readFileSync(`${app}/MANIFEST.sha256`,'utf8').trim().split('\n').map(s=>[s.slice(66),s.slice(0,64)])
for(const [path,hash] of manifest) assert.equal(sha(readFileSync(`${app}/${path}`)),hash,path)
const sourceFiles=execFileSync('tar',['-tzf',`${app}/SOURCE.tar.gz`],{encoding:'utf8'}).trim().split('\n')
assert.ok(!sourceFiles.some(p=>/(^|\/)(\.env|node_modules|private-manifest\.json)(\/|$)/.test(p)),'대응 소스의 비배포 입력')
assert.ok(!existsSync(`${app}/source`),'시험 소스는 압축 상태로만 배포')
const sbom=JSON.parse(readFileSync(`${app}/SBOM.cdx.json`))
assert.equal(sbom.metadata.component.licenses[0].license.id,'MIT')
assert.equal(JSON.parse(readFileSync(`${app}/composer.json`)).license,'MIT')
assert.match(readFileSync(`${app}/appinfo/info.xml`,'utf8'),/<licence>mit<\/licence>/)
assert.match(readFileSync(`${app}/LICENSE`,'utf8'),/^MIT License/)
assert.equal(sha(readFileSync(`${app}/LICENSE`)),sha(readFileSync(`${app}/js/studio/licenses/APP-MIT.txt`)))
assert.ok(!existsSync(`${app}/js/studio/licenses/APP-AGPL.txt`),'폐기한 앱 AGPL 고지 잔존')
const ids=new Set()
for(const c of sbom.components) {
 assert.ok(!ids.has(c['bom-ref']),`중복 SBOM id: ${c['bom-ref']}`);ids.add(c['bom-ref'])
 const props=Object.fromEntries(c.properties?.map(p=>[p.name,p.value])??[])
 if(props['rhwp:notice-file']) assert.ok(existsSync(`${app}/${props['rhwp:notice-file']}`),c.name)
 else if(props['rhwp:notice-directory']) assert.ok(readdirSync(`${app}/${props['rhwp:notice-directory']}`).length,c.name)
 else {
  assert.ok(props['rhwp:notice-files'],`빈 고지: ${c.name}`)
  let dir=''
  if(c['bom-ref'].startsWith('npm:') && !c['bom-ref'].startsWith('npm:sdk:')) dir=`licenses/npm/${c['bom-ref'].split(':')[1]}/${c.name}/${c.version}/`
  else if(c['bom-ref'].startsWith('cargo:')) dir=`licenses/cargo/${c.name}/${c.version}/`
  for(const f of props['rhwp:notice-files'].split(',')) assert.ok(existsSync(`${app}/${dir}${f}`),`${c.name}: ${f}`)
 }
}
// MIT 전환으로 의도적으로 변경한 앱 메타데이터/고지만 비교에서 제외한다.
// 모든 PHP/JS/WASM/폰트 등 실행 자산은 기존 기능 시험본과 계속 대조한다.
const runtime=rows=>Object.fromEntries(rows.filter(([p])=>/^(appinfo|lib|templates|css|js)\//.test(p) && p!=='appinfo/info.xml' && !/^js\/studio\/licenses\/APP-(AGPL|MIT)\.txt$/.test(p)))
const baseline=readFileSync(process.argv[2] ?? 'artifacts/p6-tested-runtime-manifest.sha256','utf8').trim().split('\n').map(s=>[s.slice(66),s.slice(0,64)])
assert.deepEqual(runtime(manifest),runtime(baseline),'기존 기능 시험 이후 실행 파일 변경')
const status=JSON.parse(readFileSync(`${app}/RELEASE-STATUS.json`))
assert.deepEqual(status.blockers,[])
assert.equal(status.noticeStatus,'complete-conservative-inventory')
const result={status:'PASS',components:sbom.components.length,manifestFiles:manifest.length,noticeBlockers:status.blockers.length,noticeAudit:status.noticeAudit,runtimeFilesUnchanged:Object.keys(runtime(manifest)).length,archive:pkg.archive,sha256:sha(bytes)}
writeFileSync(process.argv[3] ?? 'artifacts/p6-notice-package.json',JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result,null,2))
