param([switch]$SkipP1, [switch]$SkipRegression)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (-not $SkipP1) { & ./tools/run-p1.ps1 }
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $p6Compose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml', '-f', 'compose.p6.yaml')
    $packageInfo = Get-Content package.json -Raw | ConvertFrom-Json
    $archivePath = "artifacts/$($packageInfo.name)-$($packageInfo.version)-candidate.tar.gz"
    function Invoke-P6Docker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    Invoke-P6Docker 'p6-tools' ($p6Compose + @('run', '--rm', 'node', 'sh', '-c', 'npm ci --prefix tools/p6 --no-audit --no-fund && node tools/p6/fetch-tools.mjs && npm run lint && npm run test:unit'))
    Invoke-P6Docker 'p6-cargo' ($p6Compose + @('run', '--rm', 'rust', 'sh', '-c', 'cargo metadata --locked --offline --format-version 1 > /workspace/artifacts/p6-cargo-metadata.json'))
    Invoke-P6Docker 'p6-notice-tests' ($p6Compose + @('run', '--rm', 'node', 'node', '--test', 'tests/release/notices.test.mjs'))
    if (-not $SkipRegression) {
        & ./tools/run-p2.ps1 -SkipP1
        & ./tools/run-p3.ps1 -SkipP1
        & ./tools/run-p4.ps1 -SkipP1
        & ./tools/run-p5.ps1 -SkipP1
    }
    Invoke-P6Docker 'p6-s3-start' ($p6Compose + @('up', '-d', '--wait', 's3', 'nextcloud-s3', 'proxy'))
    Invoke-P6Docker 'p6-s3-setup' ($p6Compose + @('exec', '-T', '-u', 'www-data', 'nextcloud-s3', 'sh', '/p0-tools/p6/setup-s3.sh'))
    Invoke-P6Docker 'p6-s3-php' ($p6Compose + @('exec', '-T', '-u', 'www-data', 'nextcloud-s3', 'php', '/p0-tests/p2-check.php'))
    Invoke-P6Docker 'p6-s3-copy-setup' ($p6Compose + @('exec', '-T', '-u', 'www-data', 'nextcloud-s3', 'php', '/p0-tests/p5.php', 'setup'))
    Invoke-P6Docker 'p6-s3-copy' ($p6Compose + @('exec', '-T', '-u', 'www-data', 'nextcloud-s3', 'php', '/p0-tests/p5-copy.php'))
    Invoke-P6Docker 'p6-s3-state' ($p6Compose + @('exec', '-T', '-u', 'www-data', 'nextcloud-s3', 'php', '/p0-tests/p2.php', 'state'))
    Copy-Item artifacts/p6-s3-state.log artifacts/p6-s3-state.json
    foreach ($service in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-P6Docker "p6-$service-install" ($p6Compose + @('exec', '-T', '-u', 'www-data', $service, 'sh', '/p0-tools/install-p1.sh'))
        Invoke-P6Docker "p6-$service-php-unit" ($p6Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/p0-tests/p6-format.php'))
        Invoke-P6Docker "p6-$service-tools-copy" ($p6Compose + @('cp', '.upstream/p6-tools/phpstan.phar', "${service}:/tmp/phpstan.phar"))
        Invoke-P6Docker "p6-$service-phpstan" ($p6Compose + @('exec', '-T', '-u', 'www-data', $service, 'php', '/tmp/phpstan.phar', 'analyse', '-c', '/p0-tools/p6/phpstan.neon', '--no-progress'))
    }
    Invoke-P6Docker 'p6-package' ($p6Compose + @('run', '--rm', 'node', 'npm', 'run', 'package', '--', '--provisional'))
    foreach ($service in @('nextcloud', 'nextcloud-subdir', 'nextcloud-s3')) {
        Invoke-P6Docker "p6-$service-package-copy" ($p6Compose + @('cp', $archivePath, "${service}:/tmp/nc-rhwp-editor-candidate.tar.gz"))
        Invoke-P6Docker "p6-$service-lifecycle" ($p6Compose + @('exec', '-T', '-u', 'www-data', $service, 'sh', '/p0-tools/p6/lifecycle.sh'))
    }
    Invoke-P6Docker 'p6-restart' ($p6Compose + @('restart', 'nextcloud', 'nextcloud-subdir', 'nextcloud-s3'))
    Invoke-P6Docker 'p6-ready' ($p6Compose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir', 'nextcloud-s3', 's3', 'proxy'))
    Invoke-P6Docker 'p6-e2e' ($p6Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p6.mjs'))
    Invoke-P6Docker 'p6-s3-versions' ($p6Compose + @('exec', '-T', '-u', 'www-data', 'nextcloud-s3', 'php', '/p0-tests/p6.php', 'storage'))
    & ./tools/run-p6-garage.ps1
    Write-Output '검사 통과. 패키지는 운영 잔여 게이트가 있는 candidate이며 P6-report.md를 확인하세요.'
} finally { Pop-Location }
