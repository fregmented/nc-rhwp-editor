param([switch]$SkipP1)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (-not $SkipP1) { & ./tools/run-p1.ps1 }
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $p3Compose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml')
    function Invoke-P3Docker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    Invoke-P3Docker 'p3-build' ($p3Compose + @('run', '--rm', 'node', 'sh', '-c', 'npm ci --no-audit --no-fund && npm run typecheck && npm run test:sdk && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-editor.mjs'))
    $p3State = @{}
    foreach ($service in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-P3Docker "p3-$service-install" ($p3Compose + @('exec', '-T', '-u', 'www-data', $service, 'sh', '/p0-tools/install-p1.sh'))
        Invoke-P3Docker "p3-$service-revision" ($p3Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p3-revision.php'))
        # P2의 공개 fixture 전용 복사본/공유 시나리오를 재사용한다.
        Invoke-P3Docker "p3-$service-setup" ($p3Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p2.php', 'setup'))
        $p3State[$(if ($service -eq 'nextcloud') { 'root' } else { 'subdir' })] = Get-Content "artifacts/p3-$service-setup.log" -Raw | ConvertFrom-Json
    }
    $p3State | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 artifacts/p3-state.json
    Invoke-P3Docker 'p3-restart' ($p3Compose + @('restart', 'nextcloud', 'nextcloud-subdir'))
    Invoke-P3Docker 'p3-ready' ($p3Compose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    Invoke-P3Docker 'p3-e2e' ($p3Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p3.mjs'))
} finally { Pop-Location }
