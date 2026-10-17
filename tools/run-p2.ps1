param([switch]$SkipP1)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (-not $SkipP1) { & ./tools/run-p1.ps1 }
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $p2Compose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml')
    function Invoke-P2Docker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    $p2State = @{}
    foreach ($service in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-P2Docker "p2-$service-install" ($p2Compose + @('exec', '-T', '-u', 'www-data', $service, 'sh', '/p0-tools/install-p1.sh'))
        Invoke-P2Docker "p2-$service-setup" ($p2Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p2.php', 'setup'))
        $p2State[$(if ($service -eq 'nextcloud') { 'root' } else { 'subdir' })] = Get-Content "artifacts/p2-$service-setup.log" -Raw | ConvertFrom-Json
        Invoke-P2Docker "p2-$service-php" ($p2Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p2-check.php'))
    }
    $p2State | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 artifacts/p2-state.json
    # 테스트 인스턴스의 APCu 라우트 캐시와 OPcache를 새 컨트롤러에 맞춘다.
    Invoke-P2Docker 'p2-restart' ($p2Compose + @('restart', 'nextcloud', 'nextcloud-subdir'))
    Invoke-P2Docker 'p2-ready' ($p2Compose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    Invoke-P2Docker 'p2-e2e' ($p2Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p2.mjs'))
    foreach ($service in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-P2Docker "p2-$service-versions" ($p2Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p2.php', 'verify'))
        Invoke-P2Docker "p2-$service-mutate" ($p2Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p2.php', 'mutate'))
    }
    Invoke-P2Docker 'p2-mutated' ($p2Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p2.mjs', 'mutated'))
} finally { Pop-Location }
