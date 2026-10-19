param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $fontCompose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml', '-f', 'compose.p7.yaml')
    function Invoke-FontDocker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    if (-not $SkipBuild) {
        Invoke-FontDocker 'p7-fonts-build' ($fontCompose + @('run', '--rm', 'node', 'sh', '-c', 'npm run lint && npm run test:unit && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-studio.mjs && node tools/package-studio.mjs && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-editor.mjs'))
    }
    Invoke-FontDocker 'p7-fonts-ready' ($fontCompose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    foreach ($fontService in @('nextcloud', 'nextcloud-subdir')) {
        Invoke-FontDocker "p7-fonts-$fontService-install" ($fontCompose + @('exec', '-T', $fontService, 'sh', '/p0-tools/p7-install.sh'))
        Invoke-FontDocker "p7-fonts-$fontService-phpstan-copy" ($fontCompose + @('cp', '.upstream/p6-tools/phpstan.phar', "${fontService}:/tmp/phpstan.phar"))
        Invoke-FontDocker "p7-fonts-$fontService-phpstan" ($fontCompose + @('exec', '-T', '-u', 'www-data', $fontService, 'php', '/tmp/phpstan.phar', 'analyse', '-c', '/p0-tools/p6/phpstan.neon', '--no-progress'))
    }
    Invoke-FontDocker 'p7-fonts-restart' ($fontCompose + @('restart', 'nextcloud', 'nextcloud-subdir'))
    Invoke-FontDocker 'p7-fonts-ready' ($fontCompose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir'))
    Invoke-FontDocker 'p7-fonts-corpus' ($fontCompose + @('run', '--rm', 'node', 'node', 'tools/p7-output-corpus.mjs'))
    Invoke-FontDocker 'p7-fonts-e2e' ($fontCompose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p7-fonts.mjs'))
    Invoke-FontDocker 'p7-fonts-output-regression' ($fontCompose + @('run', '--rm', 'browser', 'node', 'tests/e2e/p7-output.mjs'))
    Invoke-FontDocker 'p7-fonts-menu-regression' ($fontCompose + @('run', '--rm', 'browser', 'node', 'tests/e2e/editor-menu.mjs'))
}
finally { Pop-Location }
