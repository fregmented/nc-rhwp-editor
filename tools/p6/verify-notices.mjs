import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const sha=b=>createHash('sha256').update(b).digest('hex')
export function verifyNoticeSources() {
 const records=JSON.parse(readFileSync('licenses/dependencies/sources.json'))
 assert.equal(new Set(records.map(r=>r.bomRef)).size,records.length,'중복 보완 고지')
 for(const r of records) {
  assert.ok(r.files.length,`빈 고지: ${r.bomRef}`)
  for(const f of r.files) {
   assert.ok(f.file.startsWith('licenses/dependencies/') && !f.file.split('/').includes('..'),'고지 경로 이탈')
   assert.equal(sha(readFileSync(f.file)),f.sha256,`보완 고지 변조: ${f.file}`)
  }
 }
 const canvas=JSON.parse(readFileSync('licenses/canvaskit/sources.json'))
 const npm=JSON.parse(readFileSync('.upstream/build-source/rhwp-studio/node_modules/canvaskit-wasm/package.json'))
 assert.equal(canvas.version,npm.version,'CanvasKit 버전 변경 시 재감사 필요')
 assert.equal(canvas.revision,'e2def78fa232884d4aedcf3ad92d4a0dd673b898')
 for(const f of canvas.files) {
  assert.ok(f.file.startsWith('licenses/canvaskit/') && !f.file.split('/').includes('..'),'CanvasKit 경로 이탈')
  assert.equal(sha(readFileSync(f.file)),f.sha256,`CanvasKit 고지 변조: ${f.file}`)
 }
 for(const name of ['skcms','etc1','brotli','freetype','harfbuzz','icu','libjpeg-turbo','libpng','libwebp','wuffs','zlib','expat','highway','delaunator-cpp','opengl-registry','egl-registry','partition_alloc','emscripten-runtime']) assert.ok(canvas.components.some(c=>c.name===name),`CanvasKit 구성요소 미확보: ${name}`)
 for(const b of canvas.binaries) assert.equal(sha(readFileSync(b.file)),b.sha256,'CanvasKit 입력 변경 시 재감사 필요')
 const deployed=readdirSync('js/studio/assets').filter(p=>/^canvaskit.*\.wasm$/.test(p))
 assert.equal(deployed.length,1)
 assert.ok(canvas.binaries.some(b=>b.sha256===sha(readFileSync(`js/studio/assets/${deployed[0]}`))),'배포 CanvasKit WASM 출처 불일치')
 const font=JSON.parse(readFileSync('licenses/canvaskit/NotoMono-metadata.json'))
 assert.equal(font.sha256,canvas.embeddedFont.sha256)
 assert.ok(font.names['13'].some(n=>n.includes('SIL Open Font License, Version 1.1')),'내장 폰트 OFL 선언 불일치')
 assert.ok(existsSync('licenses/canvaskit/NotoMono-OFL.txt'),'내장 NotoMono 전체 고지 누락')
 return { supplementalComponents:records.length,canvasComponents:canvas.components.length,canvasFiles:canvas.files.length,canvasVersion:canvas.version }
}
if(process.argv[1]?.endsWith('/verify-notices.mjs')) console.log(JSON.stringify(verifyNoticeSources()))
