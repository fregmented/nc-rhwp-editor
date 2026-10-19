import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'

const upstream = '.upstream/build-source'
const output = 'js/studio'
for (const name of ['theme-init.js', 'locale-init.js', 'favicon.ico', 'icons', 'images']) {
  cpSync(`${upstream}/rhwp-studio/public/${name}`, `${output}/${name}`, { recursive: true })
}
cpSync(`${upstream}/assets/fonts`, `${output}/fonts`, { recursive: true })
mkdirSync(`${output}/licenses`, { recursive: true })
for (const name of ['LICENSE', 'THIRD_PARTY_LICENSES.md']) {
  cpSync(`${upstream}/${name}`, `${output}/licenses/${name}`)
}
rmSync(`${output}/licenses/APP-AGPL.txt`, { force: true })
cpSync('LICENSE', `${output}/licenses/APP-MIT.txt`)
cpSync(`${upstream}/ttfs/opensource/NotoSansKR-OFL.txt`, `${output}/licenses/NotoSansKR-OFL.txt`)
cpSync(`${upstream}/ttfs/redistributable/happiness-sans/HapinessSans_License.pdf`, `${output}/licenses/HappinessSans-License.pdf`)
for (const name of readdirSync(`${output}/assets`).filter(name => name.endsWith('.css'))) {
  const path = `${output}/assets/${name}`
  writeFileSync(path, readFileSync(path, 'utf8').replaceAll('/images/icon_small_ko', '../images/icon_small_ko'))
}
// 정적 HTML을 직접 열어 인증/CSP 셸을 우회하지 않도록 PHP 템플릿으로만 배포.
let html = readFileSync(`${output}/index.html`, 'utf8')
html = html.replace('<head>', `<head>\n<meta name="rhwp-assets" content="<?php p($_['assetBase']); ?>">\n<meta name="rhwp-print-surface" content="<?php p($_['printUrl']); ?>">`)
  .replaceAll('<script ', '<script nonce="<?php p($cspNonce); ?>" ')
  .replace(/(src|href)="\.\//g, '$1="<?php p($_[\'assetBase\']); ?>')
mkdirSync('templates', { recursive: true })
writeFileSync('templates/studio.php', html)
rmSync(`${output}/index.html`)
const hashes = {}
function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`
    if (entry.isDirectory()) walk(path)
    else hashes[path] = createHash('sha256').update(readFileSync(path)).digest('hex')
  }
}
walk(output)
hashes['templates/studio.php'] = createHash('sha256').update(html).digest('hex')
mkdirSync('artifacts', { recursive: true })
writeFileSync('artifacts/p1-bundle-sha256.json', JSON.stringify(hashes, null, 2) + '\n')
console.log(`Studio 배포: ${Object.keys(hashes).length}개 자산/템플릿 SHA-256 기록`)
