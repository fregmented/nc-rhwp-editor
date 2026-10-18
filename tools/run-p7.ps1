param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $p7Compose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml', '-f', 'compose.p7.yaml')
    function Invoke-P7Docker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    if (-not $SkipBuild) {
        Invoke-P7Docker 'p7-build' ($p7Compose + @('run', '--rm', 'node', 'sh', '-c', 'npm ci --no-audit --no-fund && npm run lint && npm run test:unit && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-studio.mjs && node tools/package-studio.mjs && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-editor.mjs && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-files.mjs'))
    }
    Invoke-P7Docker 'p7-start' ($p7Compose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir', 'nextcloud33', 'nextcloud34'))
    $p7State = @{}
    foreach ($p7Service in @('nextcloud', 'nextcloud-subdir', 'nextcloud33', 'nextcloud34')) {
        Invoke-P7Docker "p7-$p7Service-install" ($p7Compose + @('exec', '-T', $p7Service, 'sh', '/p0-tools/p7-install.sh'))
        Invoke-P7Docker "p7-$p7Service-php" ($p7Compose + @('exec', '-T', '-u', 'www-data', $p7Service, 'php', '/p0-tests/p7.php'))
        Invoke-P7Docker "p7-$p7Service-save-browser" ($p7Compose + @('exec', '-T', '-u', 'www-data', $p7Service, 'php', '/p0-tests/save-browser.php'))
        Invoke-P7Docker "p7-$p7Service-phpstan-copy" ($p7Compose + @('cp', '.upstream/p6-tools/phpstan.phar', "${p7Service}:/tmp/phpstan.phar"))
        Invoke-P7Docker "p7-$p7Service-phpstan" ($p7Compose + @('exec', '-T', '-u', 'www-data', $p7Service, 'php', '/tmp/phpstan.phar', 'analyse', '-c', '/p0-tools/p6/phpstan.neon', '--no-progress'))
        if ($p7Service -in @('nextcloud', 'nextcloud-subdir')) {
            Invoke-P7Docker "p7-$p7Service-state" ($p7Compose + @('exec', '-T', '-u', 'www-data', $p7Service, 'php', '/p0-tests/p2.php', 'state'))
            $p7State[$(if ($p7Service -eq 'nextcloud') { 'root' } else { 'subdir' })] = Get-Content "artifacts/p7-$p7Service-state.log" -Raw | ConvertFrom-Json
        }
    }
    $p7State | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 artifacts/p4-state.json
    Invoke-P7Docker 'p7-restart' ($p7Compose + @('restart', 'nextcloud', 'nextcloud-subdir', 'nextcloud33', 'nextcloud34'))
    Invoke-P7Docker 'p7-ready' ($p7Compose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir', 'nextcloud33', 'nextcloud34'))
    Invoke-P7Docker 'p7-conversion' ($p7Compose + @('run', '--rm', 'node', 'node', 'tools/p7-conversion.mjs'))
    Invoke-P7Docker 'p7-e2e' ($p7Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p7.mjs'))
    Invoke-P7Docker 'p7-compat-e2e' ($p7Compose + @('run', '--rm', '-e', 'P7_COMPAT=1', 'browser', 'node', 'tests/e2e/p7.mjs'))
    Invoke-P7Docker 'hwp-hwpx-corpus' ($p7Compose + @('run', '--rm', 'node', 'node', 'tools/hwp-hwpx-corpus.mjs'))
    Invoke-P7Docker 'hwp-hwpx-e2e' ($p7Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/hwp-hwpx.mjs'))
    Invoke-P7Docker 'hwp-hwpx-compat-e2e' ($p7Compose + @('run', '--rm', '-e', 'P7_COMPAT=1', 'browser', 'node', 'tests/e2e/hwp-hwpx.mjs'))
    Invoke-P7Docker 'p7-keyboard' ($p7Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p7-keyboard.mjs'))
    Invoke-P7Docker 'p7-startup' ($p7Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/startup.mjs'))
    Invoke-P7Docker 'p7-editor-menu' ($p7Compose + @('run', '--rm', '-e', 'P7_NO_UUID=1', 'browser', 'node', 'tests/e2e/editor-menu.mjs'))
    Invoke-P7Docker 'p7-save-browser' ($p7Compose + @('run', '--rm', 'browser', 'node', 'tests/e2e/save-browser.mjs'))
    Invoke-P7Docker 'p7-runtime-manifest' ($p7Compose + @('run', '--rm', 'node', 'node', 'tools/p7-record-runtime.mjs'))
} finally { Pop-Location }
