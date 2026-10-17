param([switch]$SkipP1, [switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (-not $SkipP1) { & ./tools/run-p1.ps1 }
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $p5Compose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml')
    function Invoke-P5Docker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    if (-not $SkipBuild) {
        Invoke-P5Docker 'p5-build' ($p5Compose + @('run', '--rm', 'node', 'sh', '-c', 'npm ci --no-audit --no-fund && npm run verify:upstream && npm run typecheck && npm run test:sdk && npm run build && node --test tests/frontend/save-safety.test.mjs && node tools/p5-corpus.mjs && sh tools/build-p1.sh'))
    }
    $p5State = @{}
    foreach ($service in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-P5Docker "p5-$service-install" ($p5Compose + @('exec', '-T', '-u', 'www-data', $service, 'sh', '/p0-tools/install-p1.sh'))
        Invoke-P5Docker "p5-$service-setup" ($p5Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p5.php', 'setup'))
        $p5State[$(if ($service -eq 'nextcloud') { 'root' } else { 'subdir' })] = Get-Content "artifacts/p5-$service-setup.log" -Raw | ConvertFrom-Json
        Invoke-P5Docker "p5-$service-php" ($p5Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p5.php', 'check'))
        Invoke-P5Docker "p5-$service-copy" ($p5Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p5-copy.php'))
    }
    $p5State | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 artifacts/p5-state.json
    Invoke-P5Docker 'p5-restart' ($p5Compose + @('restart', 'nextcloud', 'nextcloud-subdir'))
    Invoke-P5Docker 'p5-ready' ($p5Compose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    Invoke-P5Docker 'p5-e2e' ($p5Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p5.mjs'))
    Invoke-P5Docker 'p5-extra' ($p5Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p5-extra.mjs'))
} finally { Pop-Location }
