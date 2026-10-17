import { readFileSync, writeFileSync } from 'node:fs'
const targets = new Set(['@nodable/entities','@tokenizer/token','agent-base','byte-length','data-uri-to-buffer','https-proxy-agent','@puppeteer/browsers','@rolldown/binding-linux-x64-gnu','@rollup/rollup-linux-x64-gnu','@rollup/rollup-linux-x64-musl','filelist','is-module','is-regexp','jake','puppeteer-core','canvaskit-wasm'])
const sbom = JSON.parse(readFileSync('artifacts/p6-sbom.cdx.json'))
const names = [...new Set(sbom.components.filter(c => c['bom-ref'].startsWith('npm:') && targets.has(c.name)).map(c => `${c.name}@${c.version}`))]
const results = await Promise.all(names.map(async id => {
  const split = id.lastIndexOf('@'), name = id.slice(0, split), version = id.slice(split + 1)
  const meta = await (await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}/${version}`)).json()
  return { name, version, repository: meta.repository, gitHead: meta.gitHead, license: meta.license, tarball: meta.dist?.tarball, time: meta.time }
}))
writeFileSync('artifacts/p6-notice-metadata.json', JSON.stringify(results, null, 2) + '\n')
console.log(JSON.stringify(results, null, 2))
