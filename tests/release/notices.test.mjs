import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
const canvas=JSON.parse(readFileSync('licenses/canvaskit/sources.json'))
const sandbox=mkdtempSync(`${tmpdir()}/rhwp-notices-test-`)
for(const path of ['licenses','tools/p6/verify-notices.mjs','.upstream/build-source/rhwp-studio/node_modules/canvaskit-wasm/package.json',...canvas.binaries.map(b=>b.file),'js/studio/assets']) {
 mkdirSync(dirname(`${sandbox}/${path}`),{recursive:true})
 cpSync(path,`${sandbox}/${path}`,{recursive:true})
}
const verify=()=>spawnSync(process.execPath,['tools/p6/verify-notices.mjs'],{cwd:sandbox,encoding:'utf8'})
test('고정 원문·버전·배포 WASM 고지 대조',()=>assert.equal(verify().status,0))
test('고지 변조 시 실패',()=>{
 const path=`${sandbox}/${canvas.files[0].file}`, original=readFileSync(path)
 writeFileSync(path,Buffer.concat([original,Buffer.from('tampered')]))
 const result=verify(); assert.notEqual(result.status,0); assert.match(result.stderr,/고지 변조/)
 writeFileSync(path,original)
})
test('내장 폰트 고지 누락 시 실패',()=>{
 const path=`${sandbox}/licenses/canvaskit/NotoMono-OFL.txt`,original=readFileSync(path)
 unlinkSync(path); assert.notEqual(verify().status,0); writeFileSync(path,original)
})
test('CanvasKit 버전 변경 시 재감사 요구',()=>{
 const path=`${sandbox}/.upstream/build-source/rhwp-studio/node_modules/canvaskit-wasm/package.json`,original=readFileSync(path)
 writeFileSync(path,JSON.stringify({version:'0.43.0'}))
 const result=verify();assert.notEqual(result.status,0);assert.match(result.stderr,/재감사/)
 writeFileSync(path,original)
})
