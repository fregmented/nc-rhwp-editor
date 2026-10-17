# P1 자체 호스팅 PoC 검증 보고서

단계: **P1-01~P1-08 / PASS**

검증일: 2026-10-17 (Asia/Seoul)

기준 앱 커밋: `d7596d6694e1618fd2fedb4a453f8ceb6c5fb982` 위의 P1 작업 트리 변경

RHWP: `1a76570e833917d15817415a53c09ad61ab3203f` / SDK·Studio·WASM 0.8.7

## 변경 파일과 동작

- `lib/Controller/StudioController.php`, `appinfo/routes.php`, `templates/poc.php`:
  일반 로그인 사용자용 `/studio`, `/poc` 셸. 안전한 GET 템플릿만 CSRF 예외를 적용한다.
  기본 인증/2FA 조건을 유지하고 응답은 `no-store`, `nosniff`를 사용한다.
- `src/poc-entry.ts`, `css/poc.css`: 로컬 HWP/HWPX 선택, 공식 SDK iframe,
  원본 형식 export 및 `-edited` 다운로드. 파일 교체 시 RHWP 미저장 확인을 유지한다.
- `tools/vite-studio.mjs`, `tools/vite-poc.mjs`, `tools/package-studio.mjs`,
  `tools/build-p1.sh`: 고정 소스에서 자체 호스팅 번들 생성. PWA 플러그인 제외,
  자산 경로/폰트 공급만 빌드 시 변환하고 원본 RHWP 파일은 수정하지 않는다.
  생성 HTML은 인증 셸 PHP 템플릿으로 전환하며 정적 `index.html`은 배포하지 않는다.
- `tools/upstream.mjs`, `upstream.lock.json`, `tools/fetch-upstream.ps1`:
  기존 고정 입력을 유지하면서 폰트·라이선스·변환 대상 입력까지 56개 SHA-256 검증.
- `compose.p1.yaml`, `tools/start-p1.sh`, `tools/install-p1.sh`, `tools/run-p1.ps1`,
  `tests/e2e/p1.mjs`, `.github/workflows/p0.yml`: 루트/하위 경로 인스턴스,
  secure context 브라우저 검증과 재현·CI 절차.

Nextcloud 기본 CSP nonce를 템플릿에서 사용한다. Studio 응답에만
`allowEvalWasm()`으로 `wasm-unsafe-eval`을 추가하고, 호스트에는 동일 오리진 iframe만 허용한다.
`unsafe-eval`, wildcard, 인라인 스크립트 허용은 추가하지 않는다.
기본 함초롬 계열은 번들 Noto 폰트로 대체한다. [라이선스 조사](P1-licenses.md) 참조.

## 개발/검증 환경

Nextcloud `35.0.0-apache`/PHP 8.5.10 및 Node 24.14.0은 기존 Compose digest를 유지한다.
브라우저 이미지는 `mcr.microsoft.com/playwright:v1.58.2-noble`,
digest `sha256:6446946a1d9fd62d9ae501312a2d76a43ee688542b21622056a372959b65d63d`다.
Playwright 실행 Node는 이미지 내 24.13.0이다.
테스트는 Chromium 145.0.7632.6, Firefox 146.0을 사용했다.

WASM은 P0에서 Rust 1.93.1/wasm-pack 0.15.0으로 빌드한 동일 산출물을 재사용했다.
P1 Studio/호스트 빌드는 Docker Node에서 수행했다. 로컬 사용자 샘플 3개는 이번에 읽지 않았다.

하위 경로 인스턴스는 독립 SQLite/스토리지 볼륨에 Apache Alias `/nextcloud`를 사용한다.
공식 Docker 이미지의 `apache-pretty-urls.config.php`가 RewriteBase `/`를 강제하므로
시험용 설치 스크립트가 이 추가 설정과 `overwritewebroot`를 `/nextcloud`로 맞춘다.
컨테이너 내부 HTTPS의 자체 서명 인증서는 테스트 컨텍스트에서만 허용한다.

## 실행 명령 및 결과

아래 검사는 모두 Docker에서 실행했다. 초기 빌드 경로/폰트 URL 오류 및 시험환경의
subdir RewriteBase 오류는 수정 후 다시 실행했으며 최종 결과는 다음과 같다.

| 실행 | 실제 결과 | 증거 |
|---|---|---|
| `docker compose run --rm node npm install --save-dev --save-exact @playwright/test@1.58.2 --ignore-scripts --no-audit --no-fund` | 의존성/lock 고정 | `package-lock.json` |
| Docker Node의 `npm ci` + Vite Studio 빌드 + `node tools/package-studio.mjs` + Vite 호스트 빌드 | PASS | `artifacts/p1-build.log`, `artifacts/p1-bundle-sha256.json` |
| `docker compose -f compose.yaml -f compose.p1.yaml run --rm node sh -c 'npm run verify:upstream && npm run typecheck && npm run test:sdk && node --test .upstream/build-source/npm/editor/tests/*.test.mjs'` | SHA 56개, strict TS, 테스트 33개 PASS | `artifacts/p1-node-checks.log` |
| 두 NC 서비스에서 `sh /p0-tools/install-p1.sh` | 앱 활성화, PHP 컨트롤러/템플릿 문법 PASS | Docker 실행 출력 |
| subdir에서 `php /p0-tests/p0.php setup` | A/B 시험 계정 및 샘플 사본 준비 PASS | Docker 실행 출력 |
| `docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/p1.mjs` | 전체 PASS, 종료 코드 0 | `artifacts/p1-e2e.log`, `artifacts/p1/results.json` |

깨끗한 환경에서 전체 재현은 `./tools/run-p1.ps1`이다. 이 통합 래퍼 자체의 처음부터 끝까지
재실행과 원격 GitHub CI는 NOT RUN이며, 구성 단계와 최종 E2E를 위 명령으로 실행했다.

## 브라우저 수용 결과

`test_samples/public/p0-basic.hwp`, `p0-basic.hwpx`의 원본 해시를 보존하면서 실행했다.
문서를 SDK로 열고 실제 iframe 입력 영역에서 키보드로 마커를 삽입했다.
다운로드한 bytes의 HWP/ZIP 시그니처, RHWP 자기 재로드 후 마커와 기존 텍스트 보존을 확인하고,
내보낸 사본을 다시 브라우저에 열었다. 파일 교체 확인창에서는 `저장 안 함`을 명시적으로 선택했다.

| 환경 | HWP 열기·편집·export·재열기 | HWPX 열기·편집·export·재열기 | 외부 요청 | CSP/HTTP 자산 오류 | 서비스워커 |
|---|---|---|---:|---:|---:|
| Chromium / 루트 | PASS | PASS | 0 | 0 | 0 |
| Firefox / 루트 | PASS | PASS | 0 | 0 | 0 |
| Chromium / `/nextcloud` | PASS | PASS | 0 | 0 | 0 |
| Firefox / `/nextcloud` | PASS | PASS | 0 | 0 | 0 |

모두 HTTP(S) 동일 오리진 iframe 및 `chrome=embed`를 확인했다.
WASM 요청 성공, 기본 바탕/돋움 FontFace의 `loaded` 상태, secure context에서 서비스워커
등록 0건을 검사했다. Firefox는 초기 인증 리다이렉트에서 받은 자산을 캐시할 수 있어
폰트 요청 개수 대신 실제 로드 상태를 확인한다. 편집 중 외부 요청은 URL 원점으로 검사한다.
인증 전 `/studio` 접근은 로그인 페이지로 이동했다. 네트워크 URL 목록과 화면 4개,
내보낸 사본 8개는 `artifacts/p1/`에 남겼다.

## 보안·데이터 손실 검토 및 남은 범위

원본 샘플은 변경하지 않았다. 다운로드에 `notifySaved()`를 호출하지 않아 영속화가
확인되지 않은 상태를 저장 완료로 처리하지 않는다. export 실패 시 편집기를 파괴하지 않는다.
별도 토큰·외부 서버·상시 Node 프로세스는 사용하지 않는다.

이 결과는 기본 합성 문서의 자기 재로드 및 텍스트 보존 검사다. 한컴과의 시각적 동일성,
복잡한 개체·표·수식·암호화 문서의 무손실 보증은 NOT RUN이다.
Nextcloud 파일 API/원본 저장·ACL·충돌 제어는 P2/P3, Files 액션은 P4 범위다.
자동 저장/일반 dirty 이벤트/Ctrl+S 호스트 저장 연결은 P5에서 다룬다.
reverse proxy/S3/전체 배포 라이선스·SBOM은 P6 게이트로 남는다.

다음 작업: **P2 FileController 및 인증·권한·조건부 저장 API 구현.**
