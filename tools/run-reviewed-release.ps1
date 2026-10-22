param()
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    # 재빌드 → 시작 전 해시 → 지원 NC 행렬 → 같은 빌드의 후속 기능 → 패키지.
    & ./tools/run-p7.ps1
    & ./tools/run-p7-output.ps1 -SkipBuild
    & ./tools/run-p7-fonts.ps1 -SkipBuild
    $releaseCompose = @('compose', '-f', 'compose.yaml', '-f', 'compose.p1.yaml', '-f', 'compose.p7.yaml')
    docker @releaseCompose run --rm node node tools/review-font-fixtures.mjs
    if ($LASTEXITCODE -ne 0) { throw '글꼴 회귀 입력 생성 실패' }
    foreach ($test in @('review-history', 'review-fonts')) {
        docker @releaseCompose run --rm browser node "tests/e2e/$test.mjs"
        if ($LASTEXITCODE -ne 0) { throw "보안·표시 회귀 실패: $test" }
    }
    foreach ($script in @('tools/p7-record-runtime.mjs', 'tools/p7-output-record-runtime.mjs', 'tools/p7-fonts-record-runtime.mjs',
        'tools/test-evidence.mjs verify', 'tools/package-release.mjs', 'tools/p7-verify-package.mjs')) {
        $arguments = $script.Split(' ')
        docker @releaseCompose run --rm node node @arguments
        if ($LASTEXITCODE -ne 0) { throw "최종 릴리스 검증 실패: $script" }
    }
} finally { Pop-Location }
