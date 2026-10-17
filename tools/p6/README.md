# P6 도구

실행 검사는 `tools/run-p6.ps1`이 담당한다. `run-p6-garage.ps1`은 실제 Garage의
독립 Nextcloud·프록시·스토리지 검사 진입점이다. Compose 이미지와 npm lock을 고정한다.
S3/RPC 키는 호스트 포트를 공개하지 않는 시험 전용 값이다.

## 고지 수집과 출처

저장소에 수집한 고지를 커밋하므로 평상시 패키징에 고지 다운로드는 필요 없다.
`fetch-font-notices.mjs`는 공식 폰트 소유자의 원문·정책과 SHA-256을 수집한다.
Cafe24는 WOFF2 내장 저작권문과 공식 웹사이트의 라이선스 안내를 함께 대조한다.
`collect-notices.mjs`는 누락된 npm/Cargo 고지를 게시된 정확 Git revision에서 찾는다.
npm 소스의 name/version이 맞지 않거나 원문을 찾지 못하면 추측해서 대체하지 않는다.
보완 파일은 `licenses/dependencies/sources.json`에 원문 URL·revision·SHA-256을 남긴다.

```powershell
docker compose -f compose.yaml -f compose.p1.yaml -f compose.p6.yaml run --rm node node tools/p6/fetch-font-notices.mjs
docker compose -f compose.yaml -f compose.p1.yaml -f compose.p6.yaml run --rm node node tools/p6/collect-notices.mjs
```

두 번째 명령은 기존 `artifacts/p6-sbom.cdx.json`과 Cargo metadata를 입력으로 사용한다.
보완 수집을 갱신할 때는 보완 전 SBOM을 보존하고 원문 diff를 검토한다.
누락은 `artifacts/p6-notice-gaps.json`, 배포 후보의 잔여 항목은 `RELEASE-STATUS.json`에 기록한다.

WOFF2 원 메타데이터 추출은 Docker의
`python:3.13.7-slim@sha256:5f55cdf0c5d9dc1a415637a5ccc4a9e18663ad203673173b8cda8f8dcacef689`,
`fonttools[woff]==4.60.1`로 `font-metadata.py`를 실행했다. 폰트 바이트는 변경하지 않는다.
전체 추출은 `artifacts/p6-font-metadata.json`, Cafe24 원문·폰트 해시는
`licenses/fonts/cafe24-font-metadata.json`에 남는다. Python은 앱 런타임 의존성이 아니다.
