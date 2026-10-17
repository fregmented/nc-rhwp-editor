param([switch]$SkipP1)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (-not $SkipP1) { & ./tools/run-p1.ps1 }
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $p4Compose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml')
    function Invoke-P4Docker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    Invoke-P4Docker 'p4-build' ($p4Compose + @('run', '--rm', 'node', 'sh', '-c', 'npm ci --no-audit --no-fund && npm run typecheck && npm run test:sdk && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-editor.mjs && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-files.mjs'))
    $p4State = @{}
    foreach ($service in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-P4Docker "p4-$service-install" ($p4Compose + @('exec', '-T', '-u', 'www-data', $service, 'sh', '/p0-tools/install-p1.sh'))
        Invoke-P4Docker "p4-$service-setup" ($p4Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p2.php', 'setup'))
        $p4State[$(if ($service -eq 'nextcloud') { 'root' } else { 'subdir' })] = Get-Content "artifacts/p4-$service-setup.log" -Raw | ConvertFrom-Json
    }
    $p4State | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 artifacts/p4-state.json
    Invoke-P4Docker 'p4-restart' ($p4Compose + @('restart', 'nextcloud', 'nextcloud-subdir'))
    Invoke-P4Docker 'p4-ready' ($p4Compose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    Invoke-P4Docker 'p4-e2e' ($p4Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p4.mjs'))
    Invoke-P4Docker 'p4-errors' ($p4Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p4-errors.mjs'))
} finally { Pop-Location }
