import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const revision='e2def78fa232884d4aedcf3ad92d4a0dd673b898'
const root='licenses/canvaskit'
mkdirSync(root,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex')
async function get(url) {
 mkdirSync('artifacts/p6-notice-downloads',{recursive:true})
 const cache=`artifacts/p6-notice-downloads/${sha(url)}`
 if(existsSync(cache)) return readFileSync(cache)
 for(let attempt=0;attempt<4;attempt++) {
  const r=await fetch(url,{signal:AbortSignal.timeout(30000)})
  if(r.ok) { const b=Buffer.from(await r.arrayBuffer()); writeFileSync(cache,b); return b }
  if(r.status===404) return null
  await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)))
 }
 return null
}
const files=[], components=[]
function save(component,path,url,bytes,kind='notice') {
 if (!bytes) throw new Error(`원문 없음: ${url}`)
 const file=`${root}/${component}/${path}`
 mkdirSync(file.slice(0,file.lastIndexOf('/')),{recursive:true})
 writeFileSync(file,bytes)
 files.push({component,file,url,sha256:sha(bytes),kind})
 return bytes
}
async function github(component,repo,rev,path,kind='notice') {
 const url=`https://raw.githubusercontent.com/${repo}/${rev}/${path}`
 return save(component,path,url,await get(url),kind)
}
const deps=(await github('skia','google/skia',revision,'DEPS','evidence')).toString()
for (const path of ['LICENSE','modules/canvaskit/compile.sh','modules/canvaskit/BUILD.gn','modules/canvaskit/npm_build/package.json','bin/activate-emsdk','gn/skia.gni','BUILD.gn','modules/canvaskit/fonts/README.md','modules/skcms/LICENSE','third_party/etc1/LICENSE','third_party/harfbuzz/LICENSE','third_party/wuffs/LICENSE']) await github('skia','google/skia',revision,path,/LICENSE$/.test(path)?'notice':'evidence')
for (const name of ['brotli','freetype2','harfbuzz','icu','libjpeg-turbo','libpng','libwebp','wuffs','zlib']) await github('skia','google/skia',revision,`third_party/${name}/BUILD.gn`,'evidence')
await github('skia','google/skia',revision,'src/partition_alloc/BUILD.gn','evidence')
for(const [name,path] of [['skcms','modules/skcms'],['etc1','third_party/etc1']]) components.push({name,repository:'https://github.com/google/skia',revision,scope:'고정 Skia 내부 별도 라이선스 코드',noticeDirectory:`licenses/canvaskit/skia/${path}`})
// compile.sh의 기본/full WebGL 경로 + GN의 내장 코드. 링크 최적화로 제거될
// 가능성이 있어도 버전 고정한 상한 집합의 고지를 제공한다.
const names=['brotli','freetype','harfbuzz','icu','libjpeg-turbo','libpng','libwebp','wuffs','zlib','expat','highway','delaunator-cpp','opengl-registry','egl-registry','partition_alloc']
for (const name of names) {
 const match=new RegExp(`['"]third_party/externals/${name}['"]\\s*:\\s*['"]([^'"@]+)@([a-f0-9]{40})['"]`).exec(deps)
 if(!match) throw new Error(`DEPS pin 없음: ${name}`)
 const [,repo,rev]=match
 const listingUrl=`${repo.replace(/\/$/,'')}/+/${rev}/?format=JSON`
 // Skia의 Khronos 미러는 일부 tree URL에 오류를 반환한다. 동일 고정 SHA의
 // Khronos 공식 저장소에서 헤더 내 허가문을 직접 가져온다.
 const list=['opengl-registry','egl-registry'].includes(name) ? null : await get(listingUrl)
 if(!list && ['opengl-registry','egl-registry'].includes(name)) {
  const project = name==='opengl-registry' ? 'OpenGL-Registry' : 'EGL-Registry'
  const paths = name==='opengl-registry' ? ['api/GLES2/gl2.h','api/GLES3/gl3.h','api/GL/glcorearb.h'] : ['api/EGL/egl.h','api/EGL/eglext.h','api/KHR/khrplatform.h']
  for(const p of paths) await github(name,`KhronosGroup/${project}`,rev,p)
  components.push({name,repository:repo,revision:rev,scope:'DEPS의 Khronos 헤더 원문 내 저작권·허가 본문'})
  continue
 }
 if(!list) throw new Error(`DEPS tree 없음: ${name}`)
 const tree=JSON.parse(list.toString().replace(/^\)\]\}'\n/,''))
 const candidates=tree.entries.filter(e=>e.type==='blob' && /^(license|copying|copyright|notice|authors|readme)([._-]|$)/i.test(e.name)).map(e=>e.name)
 if(name==='freetype') candidates.push('docs/FTL.TXT','src/bdf/README','src/pcf/README','src/base/fthash.c','include/freetype/internal/fthash.h','src/gzip/zlib.h','src/autofit/ft-hb-ft.c','src/autofit/ft-hb-decls.h','src/autofit/ft-hb-types.h','src/autofit/hb-script-list.h')
 if(name==='icu') candidates.push('LICENSE')
 if(name==='zlib') candidates.push('zlib.h','contrib/optimizations/README')
 if(name==='libpng') candidates.push('png.h')
 if(name==='wuffs') candidates.push('release/c/wuffs-v0.3.c')
 if(name==='partition_alloc') candidates.push('src/partition_alloc/partition_alloc_base/third_party/modp_b64/LICENSE','src/partition_alloc/third_party/README.chromium')
 let count=0
 if(name==='partition_alloc') {
  const infoUrl=`${repo}/+/${rev}?format=JSON`
  const info=await get(infoUrl)
  save(name,'source-commit.json',infoUrl,info,'evidence')
  const message=JSON.parse(info.toString().replace(/^\)\]\}'\n/,'' )).message
  console.log(`partition_alloc provenance: ${message}`)
  const origin=/GitOrigin-RevId: ([a-f0-9]{40})/.exec(message)?.[1]
  if(origin) {
   const url=`https://chromium.googlesource.com/chromium/src/+/${origin}/LICENSE?format=TEXT`
   const b=await get(url)
   if(b) { save(name,'LICENSE',url,Buffer.from(b.toString().trim(),'base64'));count++ }
  }
 }
 for(const path of [...new Set(candidates)]) {
  const url=`${repo.replace(/\/$/,'')}/+/${rev}/${path}?format=TEXT`
  const encoded=await get(url)
  if(!encoded) continue
  const bytes=Buffer.from(encoded.toString().trim(),'base64')
  save(name,path,url,bytes); count++
 }
 if(!count) throw new Error(`고지 없음: ${name}`)
 components.push({name,repository:repo,revision:rev,scope:'CanvasKit 고정 DEPS와 기본/full WebGL 빌드의 보수적 고지 집합'})
 console.log(`PASS: ${name} (${count})`)
}
// Emscripten 4.0.7의 JS glue, musl/libc++/compiler-rt 런타임 고지도 포함한다.
const emRepo='emscripten-core/emscripten'
const emCommit=JSON.parse((await get(`https://api.github.com/repos/${emRepo}/commits/4.0.7`)).toString()).sha
const emTree=JSON.parse((await get(`https://api.github.com/repos/${emRepo}/git/trees/${emCommit}?recursive=1`)).toString())
const emPaths=emTree.tree.filter(e=>e.type==='blob' && /^(LICENSE|AUTHORS|system\/lib\/)/.test(e.path) && /(^|\/)(licen[cs]e|copying|copyright|notice|authors)([._-]|$)/i.test(e.path)).map(e=>e.path)
for(const p of emPaths) await github('emscripten',emRepo,emCommit,p)
components.push({name:'emscripten-runtime',repository:emRepo,revision:emCommit,version:'4.0.7',scope:'Skia bin/activate-emsdk 지정 버전; system/lib 고지 전체 상한 집합'})
// 내장 NotoMono 폰트 자체 메타데이터도 별도 대조할 수 있도록 원본 해시 고정.
const fontUrl=`https://raw.githubusercontent.com/google/skia/${revision}/modules/canvaskit/fonts/NotoMono-Regular.ttf`
const font=await get(fontUrl)
writeFileSync('artifacts/NotoMono-Regular.ttf',font)
const binaries=[]
for(const p of ['.upstream/build-source/rhwp-studio/node_modules/canvaskit-wasm/bin/canvaskit.wasm','.upstream/build-source/rhwp-studio/node_modules/canvaskit-wasm/bin/full/canvaskit.wasm']) binaries.push({file:p,sha256:sha(readFileSync(p))})
writeFileSync(`${root}/sources.json`,JSON.stringify({name:'canvaskit-wasm',version:'0.42.0',revision,provenance:'npm 0.42.0 gitHead; DEPS 커밋과 compile.sh/BUILD.gn 보존. 링크 최적화 후 최소 목록이 아닌 보수적 상한 집합.',components,files,binaries,embeddedFont:{url:fontUrl,sha256:sha(font)}},null,2)+'\n')
