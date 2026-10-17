$ErrorActionPreference = 'Stop'
$revision = '1a76570e833917d15817415a53c09ad61ab3203f'
$root = Join-Path $PSScriptRoot '..'
Push-Location $root
try {
    if (-not (Test-Path '.upstream/build-source/.git')) {
        git init .upstream/build-source
        if ($LASTEXITCODE -ne 0) { throw '업스트림 init 실패' }
        git -C .upstream/build-source remote add origin https://github.com/edwardkim/rhwp.git
        git -C .upstream/build-source fetch --depth=1 --filter=blob:none origin $revision
        if ($LASTEXITCODE -ne 0) { throw '업스트림 fetch 실패' }
    }
    git -C .upstream/build-source sparse-checkout set src crates tools bindings vendor npm rhwp-studio rhwp-shared scripts typescript ttfs template .github assets/fonts
    if ($LASTEXITCODE -ne 0) { throw 'sparse checkout 실패' }
    git -C .upstream/build-source checkout --detach $revision
    if ($LASTEXITCODE -ne 0) { throw '고정 커밋 checkout 실패' }
    # 라이브러리 include_bytes! 입력. saved/ 전체의 사용자 문서는 받지 않는다.
    New-Item -ItemType Directory -Force '.upstream/build-source/saved' | Out-Null
    Invoke-WebRequest "https://raw.githubusercontent.com/edwardkim/rhwp/$revision/saved/blank2010.hwp" -OutFile '.upstream/build-source/saved/blank2010.hwp'
    node tools/upstream.mjs verify
    if ($LASTEXITCODE -ne 0) { throw '업스트림 무결성 검사 실패' }
} finally { Pop-Location }
