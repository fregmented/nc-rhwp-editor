// 고정 lockfile/게시 리비전/정확 배포 README에 근거한 누락 고지 보완.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
const sha = b => createHash('sha256').update(b).digest('hex')
const root = 'licenses/dependencies'
const records = JSON.parse(readFileSync(`${root}/sources.json`))
const metas = JSON.parse(readFileSync('artifacts/p6-notice-metadata.json'))
async function get(url) {
 const r = await fetch(url, { signal: AbortSignal.timeout(30000) })
 if (!r.ok) throw new Error(`${r.status}: ${url}`)
 return Buffer.from(await r.arrayBuffer())
}
async function remote(repo, rev, path) {
 const url = `https://raw.githubusercontent.com/${repo}/${rev}/${path}`
 return { path, url, bytes: await get(url) }
}
function save(bomRef, evidence, files) {
 const dir = `${root}/${bomRef.replaceAll(':','_').replaceAll('/','_')}`
 mkdirSync(dir, { recursive: true })
 const output = files.map(({path, url, bytes}, i) => {
   const file = `${dir}/${i}-${path.split('/').at(-1)}`
   writeFileSync(file, bytes)
   return {file, url, sha256:sha(bytes)}
 })
 const old = records.findIndex(r => r.bomRef === bomRef)
 if (old >= 0) records.splice(old, 1)
 records.push({bomRef, ...evidence, files:output})
 writeFileSync(`${root}/sources.json`,JSON.stringify(records,null,2)+'\n')
 console.log(`PASS: ${bomRef}`)
}
for (const group of ['app','studio']) {
 const lockPath = group === 'app' ? 'package-lock.json' : '.upstream/build-source/rhwp-studio/package-lock.json'
 const base = group === 'app' ? '.' : '.upstream/build-source/rhwp-studio'
 const lock = JSON.parse(readFileSync(lockPath))
 for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path.includes('node_modules/') || !existsSync(`${base}/${path}/package.json`)) continue
  const pkg = JSON.parse(readFileSync(`${base}/${path}/package.json`))
  if (!['@tokenizer/token','agent-base','data-uri-to-buffer','https-proxy-agent','is-module'].includes(pkg.name)) continue
  const readme = readdirSync(`${base}/${path}`).find(n => /^readme\.md$/i.test(n))
  const bytes = readFileSync(`${base}/${path}/${readme}`)
  if (!/Permission is hereby granted/.test(bytes) || !/THE SOFTWARE IS PROVIDED/.test(bytes) || !/Copyright/i.test(bytes)) throw new Error(`MIT 원문 미완성: ${pkg.name}`)
  save(`npm:${group}:${pkg.name}@${pkg.version}`, {provenance:'lockfile integrity로 고정한 게시 패키지의 전체 README (MIT 저작권문 포함)', lockfile:lockPath, integrity:entry.integrity}, [{path:readme, url:entry.resolved, bytes}])
 }
}
const plans = [
 ['@nodable/entities','app','nodable/val-parsers','ac48e7ea591da372be023a481875c747535812b3','Entity/package.json',['LICENSE'],'npm gitHead의 Entity/package.json은 3.0.0으로 남아 있다. 게시된 3.1.0의 src 전체를 해당 커밋과 바이트 대조한다.'],
 ['@puppeteer/browsers','studio','puppeteer/puppeteer','15684eb7f1adf98c1c0c4a5d23a154b7995e947e','packages/browsers/package.json',['LICENSE']],
 ['puppeteer-core','studio','puppeteer/puppeteer','15684eb7f1adf98c1c0c4a5d23a154b7995e947e','packages/puppeteer-core/package.json',['LICENSE']],
 ['@rollup/rollup-linux-x64-gnu','studio','rollup/rollup','b47bdabeccbb7aa1b1d4117f2f4a781a9f6de297','npm/linux-x64-gnu/package.json',['LICENSE.md','LICENSE-CORE.md']],
 ['@rollup/rollup-linux-x64-musl','studio','rollup/rollup','b47bdabeccbb7aa1b1d4117f2f4a781a9f6de297','npm/linux-x64-musl/package.json',['LICENSE.md','LICENSE-CORE.md']],
 ['@rolldown/binding-linux-x64-gnu','studio','rolldown/rolldown','v1.2.11','packages/rolldown/package.json',['LICENSE','THIRD-PARTY-LICENSE']],
 ['filelist','studio','mde/filelist','v1.0.6','package.json',['LICENSE']],
 ['is-regexp','studio','sindresorhus/is-regexp','v1.0.0','package.json',['license']],
 ['jake','studio','jakejs/jake','v10.9.4','package.json',['LICENSE']],
]
for (const [name,group,repo,ref,manifest,paths,note] of plans) {
 const meta = metas.find(m => m.name === name)
 if (records.some(r => r.bomRef === `npm:${group}:${name}@${meta.version}`)) continue
 // 움직일 수 있는 tag는 저장 전에 commit SHA로 고정한다.
 const commit = JSON.parse(await get(`https://api.github.com/repos/${repo}/commits/${ref}`)).sha
 if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error(`commit 미확정: ${name}`)
 const source = await remote(repo,commit,manifest), pkg = JSON.parse(source.bytes)
 let proof = []
 if (name === '@nodable/entities') {
   const base = 'node_modules/@nodable/entities'
   const walk = dir => readdirSync(dir,{withFileTypes:true}).flatMap(e => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`])
   for (const file of walk(`${base}/src`)) {
    const path = file.slice(base.length+1), upstream = await remote(repo,commit,`Entity/${path}`)
    if (sha(readFileSync(file)) !== sha(upstream.bytes)) throw new Error(`게시 src 불일치: ${file}`)
    proof.push({path,sha256:sha(upstream.bytes)})
   }
 } else if (name.startsWith('@rolldown/')) {
   const published = JSON.parse(await get(`https://registry.npmjs.org/rolldown/${meta.version}`))
   if (pkg.name !== 'rolldown' || pkg.version !== meta.version || published.optionalDependencies?.[name] !== meta.version) throw new Error(`binding 릴리스 매핑 불일치: ${name}`)
 } else if (name.startsWith('@rollup/')) {
   const parent = JSON.parse((await remote(repo,commit,'package.json')).bytes)
   const published = JSON.parse(await get(`https://registry.npmjs.org/rollup/${meta.version}`))
   if (pkg.name !== name || parent.version !== meta.version || published.gitHead !== commit || published.optionalDependencies?.[name] !== meta.version) throw new Error(`native 릴리스 매핑 불일치: ${name}`)
 } else if (pkg.name !== name || pkg.version !== meta.version) throw new Error(`source 버전 불일치: ${name} (${pkg.version})`)
 const files = await Promise.all(paths.map(p => remote(repo,commit,p)))
 save(`npm:${group}:${name}@${meta.version}`, {repository:repo,revision:commit,provenance: note ?? '게시 gitHead 또는 정확 릴리스 tag를 commit으로 고정하고 모노레포 manifest/상위 optionalDependencies 대조', sourceManifest:{url:source.url,sha256:sha(source.bytes)}, ...(proof.length ? {sourceFiles:proof}: {})}, files)
}
// byte-length는 SPDX MIT 선언과 저자만 게시한다. 원문을 꾸며 만들지 않고
// 게시 manifest를 보존하고 표준 MIT 허가 본문을 별도 파일로 제공한다.
{
 const meta = metas.find(m => m.name === 'byte-length')
 const manifest = await remote('DylanPiercey/byte-length',meta.gitHead,'package.json')
 const pkg = JSON.parse(manifest.bytes)
 if (pkg.license !== 'MIT' || pkg.version !== meta.version || !pkg.author) throw new Error('byte-length MIT 선언 불일치')
 const canonical = await get('https://opensource.org/license/mit')
 writeFileSync('artifacts/mit-source.html',canonical)
 const mit = readFileSync('licenses/RHWP-MIT.txt','utf8')
 const text = `byte-length ${pkg.version}\n\n게시 manifest의 저자: ${pkg.author}\n라이선스 선언: ${pkg.license}\n원본에 별도의 저작권 연도/고지 파일은 없다. 저작권문을 추정하지 않는다.\n아래는 선언된 MIT의 표준 허가 본문이다. 원본 manifest를 함께 제공한다.\n\n${mit.slice(mit.indexOf('Permission is hereby granted'))}`
 save('npm:app:byte-length@1.0.2',{repository:'DylanPiercey/byte-length',revision:meta.gitHead,provenance:'SPDX MIT 선언·author 원본 보존 + 표준 허가 본문 (저작권 연도 생성 없음)',licenseTextSource:'https://opensource.org/license/mit'},[manifest,{path:'MIT-PERMISSION.txt',url:'https://opensource.org/license/mit',bytes:Buffer.from(text)}])
}
for (const [name,version,path] of [['batch-convert','0.1.0','tools/batch-convert'],['rhwp-native-ffi','0.1.0','bindings/Native'],['rhwp-subsecond','0.0.0','tools/rhwp-subsecond']]) {
 const rev='1a76570e833917d15817415a53c09ad61ab3203f'
 save(`cargo:${name}@${version}`,{repository:'edwardkim/rhwp',revision:rev,provenance:'개별 Cargo license 필드는 없으며 별도 라이선스 없는 RHWP 저장소 내부 코드에 root MIT 적용. native/개발 도구이며 브라우저 런타임 구성요소가 아님.'},[await remote('edwardkim/rhwp',rev,'LICENSE'),await remote('edwardkim/rhwp',rev,`${path}/Cargo.toml`)])
}
writeFileSync(`${root}/sources.json`,JSON.stringify(records,null,2)+'\n')
