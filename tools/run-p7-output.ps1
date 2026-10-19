param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $outputCompose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml', '-f', 'compose.p7.yaml')
    function Invoke-OutputDocker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    if (-not $SkipBuild) {
        Invoke-OutputDocker 'p7-output-build' ($outputCompose + @('run', '--rm', 'node', 'sh', '-c', 'npm run lint && npm run test:unit && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-studio.mjs && node tools/package-studio.mjs && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-editor.mjs'))
    }
    Invoke-OutputDocker 'p7-output-ready' ($outputCompose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    foreach ($outputService in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-OutputDocker "p7-output-$outputService-install" ($outputCompose + @('exec', '-T', $outputService, 'sh', '/p0-tools/p7-install.sh'))
        Invoke-OutputDocker "p7-output-$outputService-phpstan-copy" ($outputCompose + @('cp', '.upstream/p6-tools/phpstan.phar', "${outputService}:/tmp/phpstan.phar"))
        Invoke-OutputDocker "p7-output-$outputService-phpstan" ($outputCompose + @('exec', '-T', '-u', 'www-data', $outputService, 'php', '/tmp/phpstan.phar', 'analyse', '-c', '/p0-tools/p6/phpstan.neon', '--no-progress'))
    }
    Invoke-OutputDocker 'p7-output-restart' ($outputCompose + @('restart', 'nextcloud', 'nextcloud-subdir'))
    Invoke-OutputDocker 'p7-output-ready' ($outputCompose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    Invoke-OutputDocker 'p7-output-corpus' ($outputCompose + @('run', '--rm', 'node', 'node', 'tools/p7-output-corpus.mjs'))
    Invoke-OutputDocker 'p7-output-shell' ($outputCompose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p7-print-shell.mjs'))
    Invoke-OutputDocker 'p7-output-e2e' ($outputCompose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p7-output.mjs'))
    Invoke-OutputDocker 'p7-output-menu-regression' ($outputCompose + @('run', '--rm', 'browser', 'node', 'tests/e2e/editor-menu.mjs'))
}
finally { Pop-Location }
