$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    & ./tools/fetch-upstream.ps1
    node tools/init-env.mjs
    if ($LASTEXITCODE -ne 0) { throw '환경 준비 실패' }
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $p1Compose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml')
    function Invoke-P1Docker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    Invoke-P1Docker 'p1-node' ($p1Compose + @('run', '--rm', 'node', 'sh', '-c', 'npm ci --no-audit --no-fund && npm run typecheck && npm run test:sdk'))
    Invoke-P1Docker 'p1-wasm' ($p1Compose + @('run', '--rm', 'rust', 'sh', '/workspace/tools/build-wasm.sh'))
    Invoke-P1Docker 'p1-build' ($p1Compose + @('run', '--rm', 'node', 'sh', '/workspace/tools/build-p1.sh'))
    Invoke-P1Docker 'p1-fixtures' ($p1Compose + @('run', '--rm', 'node', 'node', 'tools/public-fixtures.mjs'))
    Invoke-P1Docker 'p1-start' ($p1Compose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    foreach ($service in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-P1Docker "p1-$service-setup" ($p1Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p0.php', 'setup'))
        Invoke-P1Docker "p1-$service-install" ($p1Compose + @('exec', '-T', '-u', 'www-data', $service, 'sh', '/p0-tools/install-p1.sh'))
    }
    Invoke-P1Docker 'p1-trusted-domain' ($p1Compose + @('exec', '-T', '-u', 'www-data', 'nextcloud', 'php', 'occ', 'config:system:set', 'trusted_domains', '2', '--value=nextcloud'))
    Invoke-P1Docker 'p1-e2e' ($p1Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p1.mjs'))
} finally { Pop-Location }
