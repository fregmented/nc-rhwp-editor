param([switch]$SkipBuild, [switch]$IncludePrivate)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    New-Item -ItemType Directory -Force artifacts | Out-Null
    $convertCompose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml', '-f', 'compose.p7.yaml')
    function Invoke-ConversionDocker([string]$Log, [string[]]$DockerArgs) {
        docker @DockerArgs > "artifacts/$Log.log" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Docker 검증 실패: artifacts/$Log.log" }
        Write-Output "PASS: $Log"
    }
    if (-not $SkipBuild) {
        Invoke-ConversionDocker 'hwp-hwpx-unit-build' ($convertCompose + @('run', '--rm', 'node', 'sh', '-c', 'npm run verify:upstream && npm run lint && npm run test:unit && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-studio.mjs && node tools/package-studio.mjs'))
    }
    $convertCorpus = @('run', '--rm', 'node', 'node', 'tools/hwp-hwpx-corpus.mjs')
    if ($IncludePrivate) { $convertCorpus += '--private' }
    Invoke-ConversionDocker 'hwp-hwpx-corpus' ($convertCompose + $convertCorpus)
    Invoke-ConversionDocker 'hwp-hwpx-start' ($convertCompose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir', 'nextcloud33', 'nextcloud34'))
    foreach ($convertService in @('nextcloud', 'nextcloud-subdir', 'nextcloud33', 'nextcloud34')) {
        Invoke-ConversionDocker "hwp-hwpx-$convertService-install" ($convertCompose + @('exec', '-T', $convertService, 'sh', '/p0-tools/install-p1.sh'))
    }
    Invoke-ConversionDocker 'hwp-hwpx-restart' ($convertCompose + @('restart', 'nextcloud', 'nextcloud-subdir', 'nextcloud33', 'nextcloud34'))
    Invoke-ConversionDocker 'hwp-hwpx-ready' ($convertCompose + @('up', '-d', '--wait', 'nextcloud', 'nextcloud-subdir', 'nextcloud33', 'nextcloud34'))
    Invoke-ConversionDocker 'hwp-hwpx-e2e' ($convertCompose + @('run', '--rm', 'browser', 'node', 'tests/e2e/hwp-hwpx.mjs'))
    Invoke-ConversionDocker 'hwp-hwpx-compat-e2e' ($convertCompose + @('run', '--rm', '-e', 'P7_COMPAT=1', 'browser', 'node', 'tests/e2e/hwp-hwpx.mjs'))
} finally { Pop-Location }
