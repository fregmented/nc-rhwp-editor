# 배포 전 최종 코드·정적 분석·보안 점검

작성일: 2026-10-18 (Asia/Seoul). 검토 기준: HEAD `277c3d6` 및 현재 작업 트리.
사용자가 수정한 `appinfo/info.xml`의 표시명·설명·작성자와 점검 중 관찰된 `PLAN.md`의 별도 변경은 보존했다. 제품 코드는 수정하지 않았다.

**판정: 운영 배포 보류.** 타입 검사와 기존 회귀가 통과해도 계정 간 문서 이력 노출과 저장 안전성 결함을 해소하기 전에는 배포 준비 완료로 볼 수 없다.
P1은 우선 수정할 높은 위험, P2는 배포 전 처리하거나 배포 범위에 맞춰 명시적으로 수용할 문제, P3는 낮은 위험의 품질 개선으로 분류했다.

## 주요 발견

### F1. [P1] 세션 쿠키 소실 후 다른 계정에서 이전 계정의 문서 이력 본문이 보임

- 위치: `tools/studio-safety.mjs:8`, `tools/vite-studio.mjs:26`.
- 포함된 고정 업스트림: `rhwp-studio/src/history/idb-store.ts:10,69,155,179`, `src/ui/history-dialog.ts:167,191,230`, `src/command/commands/edit.ts:185`.
- 자체 호스팅 패치는 embed의 자동 복구·자동 저장만 끈다. 별도 기능인 **편집 → 문서 이력 관리**는 남아 있고, 사용자·설치 경로 구분 없이 origin 공통 IndexedDB `rhwpStudioDocHistory`에 문서 IR 본문을 저장하고 전체 이력을 조회한다. `src/drafts.ts`의 사용자별 초안 구분은 이 저장소에 적용되지 않는다.
- Docker Chromium에서 A의 미저장 합성 문구를 이력으로 저장하고 인증 쿠키만 제거한 뒤 B로 로그인했다. B는 A 원본 content API에서 **404**를 받았지만, 자기 문서의 이력 목록과 비교 화면에서 A의 합성 문구를 읽었다. 별도 JavaScript 주입 없이 제품 UI로 본문을 확인했다.
- 영향: 같은 브라우저 프로필을 쓰는 다른 계정에 문서 내용 노출. 초안 기능을 켜지 않아도 수동 이력 기능으로 발생한다.
- 수정 방향: embed에서 업스트림 이력 기능의 메뉴·단축키·저장 경로를 함께 비활성화하거나, 모든 이력 저장/조회/비교/삭제에 설치 경로·UID·문서 식별자를 적용한다. 기존 사용자 구분 없는 이력의 처리도 필요하다.
- 한계: **정상 로그아웃 경로에서는 노출되지 않았다.** 정상 로그아웃의 보호 메커니즘은 확정하지 않았다. 인증 쿠키 소실은 `context.clearCookies()`로 재현했다. 실제 서버 시간 경과 만료·관리자 세션 폐기는 별도 미검증이다.
- 증거: `artifacts/final-audit/frontend-history-probe.mjs`, `frontend-history-results.json`. `bCannotReadAFile`, `bSeesAHistory`, `bSeesPrivateMarkerInComparison` 모두 true. 정상 로그아웃 대조는 `frontend-history-logout-results.json`이며 생성한 이력은 정리했다.

### F2. [P2] HWP 전자서명 문서의 수정 차단 비트 누락

- 위치: `lib/Service/DocumentFormat.php:115`.
- 보호 마스크 `2 | 4 | 16 | 256 | 512 | 1024`에서 전자서명 정보 존재 비트 **128(bit 7)**이 빠졌다. 미지원 서명 문서를 저장하지 않는다는 바로 위 주석·프로젝트 정책과 다르다. bit 7의 정의는 [한컴 공식 HWP 5.0 문서, 표 3](https://cdn.hancom.com/link/docs/%ED%95%9C%EA%B8%80%EB%AC%B8%EC%84%9C%ED%8C%8C%EC%9D%BC%ED%98%95%EC%8B%9D_5.0_revision1.3.pdf)과 고정 RHWP 파서에서 확인했다.
- Docker에서 정상 샘플의 새 사본에 해당 비트만 설정하자 `canUpdate=true`, `canSaveAs=true`가 반환됐다. 일반 HWP 바이트로 저장 요청을 보내면 수락되고 해당 비트가 사라졌다.
- 영향: 보호 문서 저장 금지 정책 누락 및 서명 속성의 의도하지 않은 소실 위험. 권한 없는 사용자의 파일 쓰기를 입증한 문제는 아니다.
- 수정 방향: bit 7을 차단하고 보호 비트별 표 기반 회귀를 추가한다. 원본 저장·사본 생성 양쪽에 일관되게 적용한다.
- 한계: 합성 플래그 fixture로 서버 차단 누락을 검증했다. 실제 공인 인증서 서명 문서의 전체 왕복은 미검증이다.
- 증거: `artifacts/final-audit/signature-flag.php`, `backend-reproduction.log`.

### F3. [P2] 쓰기 전 잠금 충돌도 사용자 quota 밖에 복구본을 계속 남김

- 위치: `lib/Service/DocumentService.php:218` (생성 `:169`, 성공 시 삭제 `:258`).
- pre-write 검증에서 새 복구본을 만든 뒤 core의 exclusive 잠금 승격이 실패하면, `LockedException` 분기에서 복구본을 지우지 않고 반환한다. 실제 원본 쓰기 전 실패인데도 보존된다.
- 별도 PHP 프로세스가 Node 공유 잠금을 보유하도록 한 Docker 재현에서 13,312바이트 파일의 저장을 2회 실패시켰다. 복구본이 **1개/13,312바이트 → 2개/26,624바이트**로 증가했고 원본은 그대로였다.
- 영향: 전역 `appdata_<instance>/nc-rhwp-editor/recovery`에 누적되므로 사용자 파일 quota로 제한되지 않는다. 파일별·사용자별 개수, 총 바이트, 보존 기간 제한도 없어 정상적인 반복 경합만으로 저장소가 증가할 수 있다.
- 수정 방향: 쓰기 전 실패 복구본은 삭제한다. 실제 복구가 필요한 실패본은 유지하되 중복 제거·용량/개수 상한·안전한 관리자 정리 정책을 둔다.
- 한계: HTTP의 느린 다운로드로 경합을 만드는 공격과 실제 디스크 고갈은 시험하지 않았다. 재현에 만든 문서·복구본은 정리했다.
- 증거: `artifacts/final-audit/recovery-retention.php`, `backend-reproduction.log`.

### F4. [P2] 구조 비교가 문단 속성과 표 내부 문자 서식을 검사하지 않음

- 위치: `tools/document-structure.mjs:28`, `:37`; 저장 게이트 `tools/studio-safety.mjs:21`.
- 본문 문단은 길이와 문자 서식만 비교하며 `getParaPropertiesAt()`의 정렬·여백·줄 간격 등을 읽지 않는다. 표는 `getTableProperties()`만 비교하고 셀 내부 문단·문자 서식을 재귀 순회하지 않는다.
- 영향: 검사하지 않는 서식이 export에서 달라져도 해당 비교만으로는 원본 저장을 막을 수 없다. 기존 테스트가 확인하는 문자 색·굵기·글꼴과 다른 검사 공백이다.
- 격리 재현: 실제 WASM의 original/reloaded 문서 중 한쪽의 정렬 `justify→center`, 좌우 여백, 줄간격 `160→240`, 표 셀 굵기 `false→true`를 바꿨다. HWP/HWPX 각각 4개, **8개 모두 실제 속성이 달라졌는데 비교가 PASS**였다. exporter의 동작과 분리해 비교기의 false negative를 입증했다.
- 수정 방향: 문단의 실제 속성과 표 내부 문단·문자 속성을 의미 단위로 비교한다. 현재 검사 대상 밖 속성에는 보존 보증을 하지 않고, 확정한 미지원 범위를 저장 정책에 반영한다.
- 한계: 공개 코퍼스 조사에서 무의미한 비활성 무늬 기본값 외에 이 누락으로 발생한 실제 exporter 손실은 아직 확정하지 못했다. 검사 공백과 실제 원본 손상을 구분해야 한다.
- 증거: `artifacts/final-audit/frontend-comparator-probe.mjs`, `frontend-comparator-results.json`, `frontend-structure-probe.mjs`, `frontend-structure-results.json`.

### F5. [P2] 시험 증거가 실제 시험한 빌드 해시에 결합되지 않음

- 위치: `tools/p7-record-runtime.mjs:4`, `:18`, `tools/package-release.mjs:22`, `:31`.
- runtime 기록기는 기존 결과 JSON의 개수와 PASS 여부만 확인한 뒤 **현재 디스크 파일**의 해시를 새 시험 기준으로 기록한다. 결과에 커밋·빌드 해시·시험 실행 ID가 없어 오래된 PASS 결과와 변경된 실행 파일을 결합할 수 있다.
- 패키징 자체도 JS/WASM 입력의 존재와 고지를 검사하지만 현재 소스의 재빌드 또는 시험 결과와의 결합을 강제하지 않는다. `npm run build`는 `build/types`를 생성하며 배포용 `js/editor.js`·`js/files.js`를 갱신하지 않는다.
- 영향: 이전 성공 로그를 재사용하거나 시험 후 코드를 바꿔도 검증된 후보로 취급할 수 있다.
- 수정 방향: 시험 시작 전에 빌드·소스 해시를 기록하고 결과가 이를 포함하게 한다. 빌드 → 시험 → 동일 해시 확인 → 패키징을 단일 게이트로 묶는다.
- 현재 상태: 이번에 검사한 기존 후보의 코드와 현재 파일은 일치했다. **현재 후보에 오래된 JS가 들어 있다는 발견은 아니다.**

### F6. [P2] 선언한 NC 33~35와 P7 기능을 필수 CI가 검증하지 않음

- 위치: `.github/workflows/p0.yml:49`~`:54`.
- 워크플로는 P6까지 실행하고 NC 33/34, 모달·파일별 초안·형식 변환의 P7, 후속 HWP→HWPX 행렬 및 최종 P7 패키지 검증을 호출하지 않는다.
- 영향: 로컬 P7 검증 기록이 있어도 이후 PR에서 현재 지원 기능이나 하위 호환성이 깨진 것을 CI가 통과시킬 수 있다.
- 수정 방향: `tools/run-p7.ps1`의 필수 행렬과 `tools/p7-verify-package.mjs`를 CI/릴리스 게이트에 연결한다. 시험 결과는 F5의 빌드 식별자와 함께 보존한다.

### F7. [P2] 업스트림 무결성 검사가 일부 입력 파일에만 적용됨

- 위치: `tools/upstream.mjs:7`~`:18`, `:19`~`:31`; `tools/fetch-upstream.ps1:15`; `tools/build-wasm.sh:11`.
- 검사는 고정 HEAD와 선택한 61개 파일의 해시를 확인하지만 실제 컴파일하는 Rust·Studio 소스 전체의 변경을 거부하지 않는다. 목록 밖 추적 파일이 수정되어도 같은 HEAD이면 통과할 수 있다. 같은 커밋으로 checkout하는 것만으로 기존 로컬 변경이 제거되지는 않는다.
- 영향: 고정 릴리스 전체가 검증되었다는 기대와 실제 보증 범위가 다르다.
- 수정 방향: 고정 커밋 대비 추적 파일 변경을 거부하고 빌드 입력에 영향을 주는 추가 파일을 통제하거나, 매번 깨끗한 격리 checkout에서 빌드한다. 의도한 호스트 패치는 별도 해시로 추적한다.
- 현재 상태: 이번 조사에서 업스트림 추적 작업 트리는 깨끗했다. 실제 변조 발견은 아니다.

## 의존성 보안 감사

사용자 동의 후 npm 공식 서비스에 이름·버전 목록만 보내 감사했다. 문서 본문·`.env`·인증정보는 전송하지 않았다. 아래 수치는 npm의 **취약 패키지 항목 수**이며, 중복 없는 개별 CVE 수가 아니다.

| 대상 | 결과 | 해석 |
|---|---:|---|
| 앱 루트 lockfile | 0 | npm 등록 권고 기준 |
| Studio 전체 lockfile | 6: high 4, moderate 1, low 1 | 모두 dev 의존성 |
| Studio `--omit=dev` | 0 | Node 런타임 의존성 기준 |
| `tools/p6` | 4: high 3, moderate 1 | 테스트 S3 에뮬레이터 도구, 앱 런타임과 구분 |

- Studio: `@babel/core@7.29.0`, `baseline-browser-mapping@2.10.29`, `brace-expansion@2.1.0/5.0.6`, `browserslist@4.28.2`, `fast-uri@3.1.2`, `source-map-js@1.2.1`. 다수는 배포 설정에서 쓰지 않는 PWA/Workbox 빌드 경로이고, source-map-js는 Vite/PostCSS 경로다. 앱 문서 입력에서 이 코드까지 도달하는 공격은 입증하지 않았다.
- 공개 권고의 예: [brace-expansion CPU 고갈](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp), [source-map-js 이벤트 루프 고갈](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).
- 테스트 도구: `s3rver@3.7.1 → busboy@0.3.1 → dicer@0.3.0`, `s3rver → fast-xml-parser@3.21.1`. [dicer 충돌](https://github.com/advisories/GHSA-wm7h-9275-46v2), [fast-xml-parser prototype pollution](https://github.com/advisories/GHSA-x3cc-x39p-42qx) 등이다. Compose에서 S3 서비스는 호스트 포트를 공개하지 않으며 운영용으로 명시하지 않았다.
- 대응: 상위 패키지/lockfile을 검증된 수정 버전으로 갱신하거나 불필요한 PWA 의존성을 제거한다. `npm audit fix --force`의 s3rver major downgrade 제안을 바로 적용하지 않는다. 업스트림 lock 변경 시 고정 해시·고지·SBOM·빌드 및 시험도 함께 갱신한다.
- 원문과 도입 경로: `artifacts/final-audit/npm-audit-*.json`, `npm-studio-chains.txt`, `npm-tools-chains.txt`.
- npm 무경고가 Rust/WASM·CanvasKit/C++ 구성요소의 무취약성을 의미하지 않는다. 해당 생태계 전체의 최신 CVE 일괄 검사는 이번에 수행하지 않았다.

## 실행 검증

AGENT.md의 Docker 원칙에 따라 Node/PHP/브라우저 검사는 고정 컨테이너에서 실행했다. 실제 Node는 24.14.0, PHP는 8.5.10이며 대상은 로컬 스토리지의 Nextcloud 35다. 이미지 digest는 `compose.yaml`과 `compose.p1.yaml`의 고정값을 사용했다.

| 검사 | 이번 실행 결과 | 로그 |
|---|---|---|
| TypeScript 타입 기반 lint, strict build | PASS | `frontend-static.log` |
| 프런트 단위 | 20/20 PASS | `frontend-static.log` |
| 고지 정상/변조/누락/버전 변경 | 4/4 PASS | `frontend-static.log` |
| 업스트림 선택 입력 SHA-256 | 61개 PASS | `frontend-static.log` |
| PHP 문법 | 14개 파일 PASS | `php-syntax-format.log` |
| DocumentFormat 기본/손상/암호화 독립 검사 | 6개 PASS | `php-syntax-format.log` |
| PHPStan 2.1.32, level 5 | PASS | `phpstan-installed.log` |
| 계정 간 문서 이력 | 문제 재현 | `frontend-history-results.json` |
| 문단·표 셀 서식 비교 | 변경 8개를 놓치는 문제 재현 | `frontend-comparator-results.json` |
| 잠금 실패 복구본·서명 비트 | 문제 2건 재현 | `backend-reproduction.log` |
| 기존 후보 코드·고지·SBOM·manifest·checksum | PASS | `package-verify.log` |
| NC 35 루트/하위 경로 × Chromium/Firefox P7 회귀 | 4개 조합 PASS | `p7-e2e.log`, `p7-results.json` |
| 선택한 개인키/AWS/GitHub 토큰 패턴 검색 | 일치 없음 | `secret-patterns.log` |

로그 경로의 기준 디렉터리는 `artifacts/final-audit/`다. 비밀정보 검색은 전문 스캐너나 전체 Git 이력 검사로 대체할 수 있는 수준은 아니다.

주요 재현 명령:

```powershell
docker compose run --rm node sh -c 'npm run lint && npm run test:unit && node --test tests/release/notices.test.mjs && npm run verify:upstream'
docker compose exec -T -u www-data nextcloud php /tmp/final-audit-phpstan.phar analyse -c /p0-tools/p6/phpstan.neon --no-progress
docker compose run --rm node node tools/p7-verify-package.mjs
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/p7.mjs
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node artifacts/final-audit/frontend-history-probe.mjs
docker compose run --rm node node artifacts/final-audit/frontend-comparator-probe.mjs
```

PHPStan은 설치 앱과 현재 `lib/`의 바이트 동일성을 먼저 확인한 뒤 표준 설정 경로에서 실행했다. 처음 별도 `/p0-app/lib` 경로를 지정한 시도는 bootstrap이 설치 경로의 같은 클래스를 불러오는 경로 중복으로 부정확한 진단을 냈다. 그 출력을 실제 코드 결함으로 집계하지 않았다. 초기 로그 `phpstan.log`도 보존했다.

기존 후보 `nc-rhwp-editor-0.0.1-candidate.tar.gz`의 검사 결과는 manifest 1,320개, SBOM 816개 구성요소, 미확보 고지 0건이다. 패키지 SHA-256은 `6c0df82b23be62a2b153574cddefa153168da90cea6de3c40f06b096853d4b1d`이다. 새 후보를 생성하거나 배포하지 않았다.

## 추가 품질 사항과 미검증 범위

- [P3] `tools/package-release.mjs:112`가 Git HEAD/status를 필수 호출하지만 제공하는 `SOURCE.tar.gz`에는 `.git`이 없다. 대응 소스를 독립 디렉터리에 풀어 재패키징할 경우, 다른 입력을 준비하더라도 이 단계가 실패한다. 검증 가능한 소스 버전 파일과 Git 없는 실행 경로가 필요하다. 정식 배포물에는 시험 당시의 소스 식별자를 함께 확정해야 한다.
- 이번에 광범위한 파서 fuzzing, 실제 서명 문서, Rust/C++ 전체 CVE 감사, PHP 8.3, NC 33/34 재실행, Primary S3 전체 회귀, 다중 NC/Redis, worker 강제 종료, 실제 디스크 고갈·운영 규모 메모리/시간 시험, 한컴 외관 대조, 원격 CI 실행·정식 서명/태그는 수행하지 않았다. 기존 P6/P7 보고서의 과거 성공을 이번 실행으로 계산하지 않았다.
- 모든 재현은 공개 샘플의 사본과 합성 문구를 사용했다. 기존 원본 샘플을 변경하지 않았다. 제품 코드 수정·커밋·운영 배포는 수행하지 않았다.

## 배포 재판정 조건

F1 계정 간 이력 격리와 F2/F3 저장 방어를 먼저 수정하고 해당 실패 재현을 회귀로 추가한다. F4의 검증 범위를 보완하거나 지원 범위를 제한하고, F5/F6/F7의 소스·빌드·시험·패키지 연결을 보강한다. 의존성 권고는 도달 가능성과 빌드 환경을 구분해 처리한 뒤 변경된 해시 기준으로 재검증한다. 운영 환경에 해당하는 P6 잔여 게이트도 완료한 이후 배포 여부를 다시 판정한다.
