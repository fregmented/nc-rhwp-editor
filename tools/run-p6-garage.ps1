param([switch]$SkipLifecycle)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $garageCompose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml', '-f', 'compose.p6.yaml')
    $packageInfo = Get-Content package.json -Raw | ConvertFrom-Json
    $archivePath = "artifacts/$($packageInfo.name)-$($packageInfo.version)-candidate.tar.gz"
    function Invoke-GarageDocker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Garage 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    Invoke-GarageDocker 'p6-garage-start' ($garageCompose + @('up', '-d', 'garage'))
    Invoke-GarageDocker 'p6-garage-layout' ($garageCompose + @('exec', '-T', 'garage', '/garage', 'layout', 'show'))
    if ((Get-Content artifacts/p6-garage-layout.log -Raw) -match 'Current cluster layout version: 0') {
        $nodeLine = docker @garageCompose exec -T garage /garage node id -q 2> artifacts/p6-garage-node.log | Select-Object -Last 1
        if ($LASTEXITCODE -ne 0) { throw 'Garage node ID 조회 실패' }
        $nodeId = $nodeLine.Split('@')[0]
        if ($nodeId -notmatch '^[0-9a-f]{64}$') { throw 'Garage node ID 형식 오류' }
        Invoke-GarageDocker 'p6-garage-assign' ($garageCompose + @('exec', '-T', 'garage', '/garage', 'layout', 'assign', '-z', 'p6', '-c', '1G', $nodeId))
        Invoke-GarageDocker 'p6-garage-apply' ($garageCompose + @('exec', '-T', 'garage', '/garage', 'layout', 'apply', '--version', '1'))
    }
    docker @garageCompose exec -T garage /garage key info p6 > $null 2>&1
    if ($LASTEXITCODE -ne 0) {
        Invoke-GarageDocker 'p6-garage-key' ($garageCompose + @('exec', '-T', 'garage', '/garage', 'key', 'import', '--yes', '-n', 'p6', 'GK000000000000000000000000', '0000000000000000000000000000000000000000000000000000000000000000'))
    }
    docker @garageCompose exec -T garage /garage bucket info nextcloud > $null 2>&1
    if ($LASTEXITCODE -ne 0) { Invoke-GarageDocker 'p6-garage-bucket' ($garageCompose + @('exec', '-T', 'garage', '/garage', 'bucket', 'create', 'nextcloud')) }
    Invoke-GarageDocker 'p6-garage-allow' ($garageCompose + @('exec', '-T', 'garage', '/garage', 'bucket', 'allow', '--read', '--write', '--owner', '--key', 'p6', 'nextcloud'))
    Invoke-GarageDocker 'p6-garage-nc-start' ($garageCompose + @('up', '-d', '--wait', 'nextcloud-garage', 'garage-proxy'))
    Invoke-GarageDocker 'p6-garage-setup' ($garageCompose + @('exec', '-T', '-u', 'www-data', 'nextcloud-garage', 'sh', '/p0-tools/p6/setup-s3.sh'))
    Invoke-GarageDocker 'p6-garage-php' ($garageCompose + @('exec', '-T', '-u', 'www-data', 'nextcloud-garage', 'php', '/p0-tests/p2-check.php'))
    Invoke-GarageDocker 'p6-garage-copy-setup' ($garageCompose + @('exec', '-T', '-u', 'www-data', 'nextcloud-garage', 'php', '/p0-tests/p5.php', 'setup'))
    Invoke-GarageDocker 'p6-garage-copy' ($garageCompose + @('exec', '-T', '-u', 'www-data', 'nextcloud-garage', 'php', '/p0-tests/p5-copy.php'))
    Invoke-GarageDocker 'p6-garage-s3-state' ($garageCompose + @('exec', '-T', '-u', 'www-data', 'nextcloud-garage', 'php', '/p0-tests/p2.php', 'state'))
    Copy-Item artifacts/p6-garage-s3-state.log artifacts/p6-garage-s3-state.json
    if (-not $SkipLifecycle) {
        Invoke-GarageDocker 'p6-garage-package-copy' ($garageCompose + @('cp', $archivePath, 'nextcloud-garage:/tmp/nc-rhwp-editor-candidate.tar.gz'))
        Invoke-GarageDocker 'p6-garage-lifecycle' ($garageCompose + @('exec', '-T', '-u', 'www-data', 'nextcloud-garage', 'sh', '/p0-tools/p6/lifecycle.sh'))
    }
    Invoke-GarageDocker 'p6-garage-restart' ($garageCompose + @('restart', 'nextcloud-garage'))
    Invoke-GarageDocker 'p6-garage-ready' ($garageCompose + @('up', '-d', '--wait', 'nextcloud-garage', 'garage-proxy'))
    Invoke-GarageDocker 'p6-garage-e2e' ($garageCompose + @('run', '--rm', '-e', 'P6_BASE_URL=https://garage-proxy/nextcloud', '-e', 'P6_STORAGE=garage-2.4.1', '-e', 'P6_PREFIX=p6-garage', 'browser', 'node', 'tests/e2e/p6.mjs'))
    Invoke-GarageDocker 'p6-garage-versions' ($garageCompose + @('exec', '-T', '-u', 'www-data', 'nextcloud-garage', 'php', '/p0-tests/p6.php', 'storage'))
} finally { Pop-Location }
