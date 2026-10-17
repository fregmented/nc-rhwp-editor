// npm/Cargo가 개별 고지를 패키지에 넣지 않은 경우, 게시된 정확 source revision에서 수집한다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, posix } from 'node:path'
import { createHash } from 'node:crypto'
const sbom = JSON.parse(readFileSync('artifacts/p6-sbom.cdx.json'))
const cargo = JSON.parse(readFileSync('artifacts/p6-cargo-metadata.json'))
const root = 'licenses/dependencies'
mkdirSync(root, { recursive: true })
const currentIds = new Set(sbom.components.map(component => component['bom-ref']))
const records = existsSync(`${root}/sources.json`) ? JSON.parse(readFileSync(`${root}/sources.json`)).filter(record => currentIds.has(record.bomRef)) : []
const errors = []
const readJson = path => JSON.parse(readFileSync(path))
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  return response.ok ? Buffer.from(await response.arrayBuffer()) : null
}
function github(url) {
  const match = /github\.com[/:]([^/]+\/[^/#]+)/.exec(url ?? '')
  return match?.[1].replace(/\.git$/, '')
}
for (const component of sbom.components.filter(c => c.properties?.some(p => p.name === 'rhwp:notice-files' && p.value === '') || (process.argv.includes('--refresh') && records.some(record => record.bomRef === c['bom-ref'])))) {
  const id = component['bom-ref']
  if (records.some(record => record.bomRef === id) && !process.argv.includes('--refresh')) continue
  try {
    let repo, revision, sourcePath = ''
    if (id.startsWith('npm:')) {
      const bytes = await get(`https://registry.npmjs.org/${encodeURIComponent(component.name)}/${component.version}`)
      if (!bytes) throw new Error('npm metadata 없음')
      const meta = JSON.parse(bytes)
      repo = github(typeof meta.repository === 'string' ? meta.repository : meta.repository?.url)
      revision = meta.gitHead
      sourcePath = meta.repository?.directory ?? ''
      if (!repo || !/^[a-f0-9]{40}$/.test(revision ?? '')) throw new Error('정확 GitHub revision 없음')
      const pkg = await get(`https://raw.githubusercontent.com/${repo}/${revision}/${sourcePath ? sourcePath + '/' : ''}package.json`)
      if (!pkg || JSON.parse(pkg).name !== component.name || JSON.parse(pkg).version !== component.version) throw new Error('source package name/version 대조 실패')
    } else {
      const item = cargo.packages.find(p => p.name === component.name && p.version === component.version)
      if (!item?.source) continue // workspace의 MIT 원문은 패키징 단계에서 root LICENSE로 해소.
      const vcs = readJson(`${dirname(item.manifest_path)}/.cargo_vcs_info.json`)
      repo = github(item.repository ?? item.homepage)
      revision = vcs.git.sha1
      sourcePath = vcs.path_in_vcs ?? ''
      if (!repo || !/^[a-f0-9]{40}$/.test(revision ?? '')) throw new Error('Cargo source revision 없음')
    }
    const paths = [...new Set([sourcePath, ''].flatMap(path => ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE-MIT', 'LICENSE-APACHE', 'LICENSE-MIT.txt', 'LICENSE-APACHE.txt', 'LICENSE.MIT', 'LICENSE.APACHE', 'LICENSE-ZLIB', 'NOTICE', 'COPYING', 'LICENCE'].map(file => path ? `${path}/${file}` : file)))]
    const found = await Promise.all(paths.map(async path => {
      let url = `https://raw.githubusercontent.com/${repo}/${revision}/${path}`
      let bytes = await get(url)
      // GitHub raw의 symlink는 대상 본문이 아니라 상대 경로 한 줄이다.
      if (bytes && /^[A-Za-z0-9_./-]+$/.test(bytes.toString().trim()) && /LICENSE|COPYING/i.test(bytes.toString())) {
        path = posix.normalize(posix.join(posix.dirname(path), bytes.toString().trim()))
        if (path.startsWith('../') || path.startsWith('/')) throw new Error('저장소 밖 license 링크')
        url = `https://raw.githubusercontent.com/${repo}/${revision}/${path}`
        bytes = await get(url)
      }
      if (!bytes || /<html/i.test(bytes.toString()) || !/licen[cs]e|permission|copyright/i.test(bytes.toString())) return null
      return { path, url, bytes }
    }))
    const notices = found.filter(Boolean)
    if (!notices.some(notice => notice.bytes.length >= 200)) throw new Error('정확 revision의 원문 없음')
    const directory = `${root}/${id.replaceAll(':', '_').replaceAll('/', '_')}`
    mkdirSync(directory, { recursive: true })
    const files = notices.map(({ path, url, bytes }, index) => {
      const file = `${directory}/${index}-${path.split('/').at(-1)}`
      writeFileSync(file, bytes)
      return { file, url, sha256: createHash('sha256').update(bytes).digest('hex') }
    })
    const previous = records.findIndex(record => record.bomRef === id)
    if (previous >= 0) records.splice(previous, 1)
    records.push({ bomRef: id, repository: repo, revision, files })
    console.log(`PASS: ${id} (${files.length})`)
  } catch (error) { errors.push({ bomRef: id, reason: error.message }); console.log(`미확보: ${id}: ${error.message}`) }
}
writeFileSync(`${root}/sources.json`, JSON.stringify(records, null, 2) + '\n')
writeFileSync('artifacts/p6-notice-gaps.json', JSON.stringify(errors, null, 2) + '\n')
