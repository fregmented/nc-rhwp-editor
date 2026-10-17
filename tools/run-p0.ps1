$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    & ./tools/fetch-upstream.ps1
    node tools/init-env.mjs
    if ($LASTEXITCODE -ne 0) { throw '환경 준비 실패' }
    New-Item -ItemType Directory -Force artifacts | Out-Null
    function Invoke-P0Docker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    Invoke-P0Docker 'node-checks' @('compose', 'run', '--rm', 'node', 'sh', '-c', 'npm ci --no-audit --no-fund && npm run verify:upstream && npm run typecheck && npm run test:sdk && node --test .upstream/build-source/npm/editor/tests/*.test.mjs')
    Invoke-P0Docker 'wasm-build' @('compose', 'run', '--rm', 'rust', 'sh', '/workspace/tools/build-wasm.sh')
    Invoke-P0Docker 'studio-build' @('compose', 'run', '--rm', 'node', 'sh', '/workspace/tools/build-studio.sh')
    Invoke-P0Docker 'public-fixtures' @('compose', 'run', '--rm', 'node', 'node', 'tools/public-fixtures.mjs')
    Invoke-P0Docker 'nextcloud-start' @('compose', 'up', '-d', '--wait', 'nextcloud')
    Invoke-P0Docker 'php-checks' @('compose', 'exec', '-T', '-u', 'www-data', 'nextcloud', 'sh', '/p0-tools/check-php.sh')
} finally { Pop-Location }
