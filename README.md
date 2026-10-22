# nc-rhwp-editor

Nextcloud 33~35용 HWP/HWPX 편집 앱이다. **Files 액션·저장 안전성 검사·선택적 자동저장·다른 이름으로 저장**을 구현했다.
Files 목록의 HWP/HWPX 파일명을 누르면 대형 미리보기·편집 모달을 연다.
작업 메뉴의 `RHWP로 열기`는 새 창을 연다. 원본 저장은 원본 형식을 유지하며,
다른 이름으로 저장에서 HWP/HWPX 형식을 선택할 수 있다. 파일 API는 세션·CSRF·권한·ETag·잠금을 검사한다.
최종 앱 ID와 배포 폴더 이름은 `nc-rhwp-editor`다.
구현 계약은 [AGENT.md](AGENT.md), 단계는 [PLAN.md](PLAN.md)를 따른다.

## 고정 환경

| 구성 | 버전/근거 |
|---|---|
| Nextcloud | `35.0.0.10`, 하위 호환 `33.0.0.16`·`34.0.0.12` |
| PHP | NC 35 `8.5.10`, NC 33 `8.4.19`, NC 34 `8.4.22`; 앱 선언 `>=8.3, <8.6` |
| Node | `24.14.0`; `@nextcloud/files` 4.0.0의 `^24.0.0` 요구사항 |
| Rust | RHWP `rust-toolchain.toml`의 `1.93.1` |
| wasm-pack | 업스트림 CI와 동일한 `0.15.0` |
| RHWP SDK/Studio/WASM | 모두 `0.8.7`, 커밋 `1a76570e833917d15817415a53c09ad61ab3203f` |
| 앱 파일 타입 | `@nextcloud/files` `4.0.0` |
| TypeScript | `7.0.2` |

Docker 이미지는 [compose.yaml](compose.yaml)의 digest로 고정한다.
NC 33/34 독립 호환성 시험 이미지는 [compose.p7.yaml](compose.p7.yaml)에 고정한다.
[upstream.lock.json](upstream.lock.json)은 업스트림 Cargo/npm lockfile, SDK,
Vite 설정 및 내장 빈 문서의 SHA-256을 고정한다. 앱 npm 의존성은
`package-lock.json`으로 고정한다. PHP 외부 패키지 의존성은 없고 NC의 OCP autoload를 사용한다.

## 깨끗한 환경에서 재현 (PowerShell + Git + Docker Desktop)

전체 절차는 `./tools/run-p0.ps1` 한 번으로 실행하고 단계별 로그를 `artifacts/`에 남길 수 있다.
개별 실행 명령은 다음과 같다.

빌드 의존성 다운로드에는 인터넷이 필요하다. Node 24는 아래 환경 파일 생성과
소스 해시 검사에 사용하며 테스트·컴파일은 Docker에서 수행한다.

```powershell
./tools/fetch-upstream.ps1
node tools/init-env.mjs
docker compose run --rm node npm ci --no-audit --no-fund
docker compose run --rm node npm run verify:upstream
docker compose run --rm node npm run typecheck
docker compose run --rm node npm run test:sdk
docker compose run --rm node node --test '.upstream/build-source/npm/editor/tests/*.test.mjs'
docker compose run --rm rust sh /workspace/tools/build-wasm.sh
docker compose run --rm node sh /workspace/tools/build-studio.sh
docker compose run --rm node node tools/public-fixtures.mjs
docker compose up -d --wait nextcloud
docker compose exec -T -u www-data nextcloud sh /p0-tools/check-php.sh
```

WASM/Studio 산출물은 `.upstream/build-source/pkg`, `rhwp-studio/dist`에 생성된다.
SHA-256 목록은 `artifacts/`에 기록된다. Studio는 P0 재현 빌드 결과이며
PWA/CSP/동일 오리진 배포용으로는 아래 P1 전용 빌드를 사용한다.

## P1 자체 호스팅 PoC

깨끗한 환경에서는 `./tools/run-p1.ps1`로 소스·WASM·Studio 빌드, 앱 설치,
Chromium/Firefox 테스트를 실행한다. 기존 P0 환경에서는 다음 명령으로 P1을 추가한다.

```powershell
# fetch-upstream.ps1로 폰트까지 확보하고 npm ci 및 P0 WASM 빌드를 끝낸 상태
docker compose run --rm node sh tools/build-p1.sh
docker compose -f compose.yaml -f compose.p1.yaml up -d --wait nextcloud nextcloud-subdir
docker compose -f compose.yaml -f compose.p1.yaml exec -T -u www-data nextcloud sh /p0-tools/install-p1.sh
docker compose -f compose.yaml -f compose.p1.yaml exec -T -u www-data nextcloud-subdir sh /p0-tools/install-p1.sh
```

기존 Nextcloud 계정으로 로그인한 뒤 [로컬 PoC](http://localhost:8080/index.php/apps/nc-rhwp-editor/poc)를 연다.
하위 경로 인스턴스는 [하위 경로 PoC](http://localhost:8081/nextcloud/index.php/apps/nc-rhwp-editor/poc)다.
로컬 HWP/HWPX를 선택해 편집한 뒤 `원본 형식으로 내보내기`를 누르면 `-edited` 사본을 다운로드한다.
이 동작은 Nextcloud 원본 저장이 아니며 `notifySaved()`를 호출하지 않는다.

Studio는 인증된 `/studio` 템플릿으로 제공하고, JS/CSS/WASM/폰트는 앱 정적 자산으로 배포한다.
기본 외부 Studio URL을 사용하지 않고 `chrome=embed`를 명시한다.
PWA 플러그인·서비스워커 등록·manifest를 제외하며, 외부 웹폰트를 끈다.
기본 함초롬 계열은 번들 Noto로 대체한다. 원본 글꼴과 모양이 달라질 수 있다.

브라우저 검증에는 `compose.p1.yaml`의 고정 Playwright 이미지와 컨테이너 내부 HTTPS를 사용한다.
개발용 자체 서명 인증서만 테스트에서 허용하며, 호스트에는 HTTP 8080/8081만 노출한다.
테스트 계정/공유 준비와 신뢰 도메인 설정을 포함한 전체 명령은 `tools/run-p1.ps1`에 있다.
중지는 `docker compose -f compose.yaml -f compose.p1.yaml down`이며 데이터 볼륨은 보존한다.

검증 결과는 [P1 보고서](docs/P1-report.md), 라이선스 조사 범위는
[P1 라이선스 기록](docs/P1-licenses.md)에 있다.

NC는 [localhost:8080](http://localhost:8080)에서만 노출된다. SQLite + 로컬 스토리지이며
`nc-rhwp-p0`라는 Compose 프로젝트를 사용한다. 관리자 `p0-admin`, 테스트 계정
`p0-a`/`p0-b`의 비밀번호는 최초 생성된 **로컬 `.env`**에서 확인한다.
저장소·시험 로그에 이 값을 올리지 않는다. `.env`를 재생성해도 기존 볼륨 계정의
비밀번호는 바뀌지 않는다.

앱 소스는 `/p0-app`에 읽기 전용 마운트한 뒤 NC의 `custom_apps/nc-rhwp-editor`에 복사하여
설치한다. 이 방식으로 원본 코드와 독립적으로 실제 제거·재설치를 검증한다.
샘플은 웹 루트 밖 `/test_samples`에 읽기 전용 마운트한다.

환경 중지는 `docker compose down`이다. 데이터 볼륨은 보존된다.
빌드 로그를 남기려면 각 Docker 명령의 stdout/stderr를 `artifacts/`에 저장한다.
CI 구성은 [.github/workflows/p0.yml](.github/workflows/p0.yml)에 있다.

## P2 파일 API

`GET /apps/nc-rhwp-editor/api/files/{fileId}/meta`, `GET .../content`, `PUT .../content`를 제공한다.
세 경로 모두 기존 로그인 세션과 Nextcloud CSRF 검증을 사용한다. PUT은
`application/octet-stream` 바이트와 GET 응답의 **따옴표 포함 ETag 그대로**를 `If-Match`로 보낸다.
프런트 연결에서는 `@nextcloud/axios`와 `generateUrl()`을 사용한다.

깨끗한 환경의 재현은 `./tools/run-p2.ps1`, 이미 P1을 설치한 Docker 시험환경에서는
`./tools/run-p2.ps1 -SkipP1`이다. 원본 입력은 `test_samples/public/`에서 읽고,
테스트 계정의 `rhwp-p2` 사본만 수정한다. 스크립트는 로컬 시험 서버를 재시작해
APCu 라우트 캐시와 OPcache를 갱신한다. CI에도 같은 P2 절차를 추가했다.

기본 서버 크기 방어선은 16 MiB다. `occ config:app:set nc-rhwp-editor max_document_bytes --value=16777216`으로
설정한다(512 B~100 MiB, PHP 가용 메모리도 검사). 이는 WASM/브라우저 최대 지원 크기 측정 결과가 아니며,
운영 최대 크기·대용량 시험은 P5/P6에 남는다. PHP/웹 서버 요청 제한도 별도로 맞춰야 한다.

원본 저장 전 AppData의 `nc-rhwp-editor/recovery`에 복구본을 만들고, 성공 시 삭제한다. 실패하면
원본 복원을 시도하고 복구본을 유지한다. 프로세스 강제 종료·스토리지 장애로 복원이 불가능하면
관리자가 서버 로그의 복구 ID를 통해 복구해야 한다. 복구본에는 문서 바이트가 있으므로
Nextcloud 데이터와 같은 접근 통제·백업·보존 정책을 적용한다. 자동 만료/복구 UI는 아직 없다.

상세 계약과 제약은 [API 계약](docs/api-contracts.md), 실행 증거와 위협 모델은
[P2 보고서](docs/P2-report.md)에 있다. 컨테이너 형식 검사는 무손실 저장 판정이 아니다.

## P3 Nextcloud 문서 편집·수동 저장

기존 P1 환경에서 `./tools/run-p3.ps1 -SkipP1`, 깨끗한 환경에서는
`./tools/run-p3.ps1`로 실행한다. Docker에서 의존성 설치·타입 검사·SDK 계약·편집기 번들,
PHP 문법·앱 설치와 브라우저 E2E를 수행한다. P2 시험용 `rhwp-p2` 사본을 초기화해 재사용한다.
루트와 하위 경로의 fileId 목록은 로컬 `artifacts/p3-state.json`에 남긴다.

로그인한 뒤 `/index.php/apps/nc-rhwp-editor/editor/{fileId}`를 연다(하위 경로는 앞에 `/nextcloud`).
`Nextcloud에 저장` 버튼은 서버 메타데이터가 수정 가능할 때만 활성화된다.
저장 형식은 서버의 `format`을 따르고, 원본 ETag를 `If-Match`로 보낸다.
응답 본문과 헤더의 새 ETag를 확인한 뒤에만 RHWP에 저장 완료를 알린다.
저장 중에는 iframe 입력과 중복 요청을 막는다. iframe과 호스트에서 Ctrl+S(macOS: ⌘S)로 같은 Nextcloud 저장을 실행한다.
동일 시각·크기의 수정도 구분하기 위해 서버 토큰에 내용 SHA-256을 포함한다.
P2에서 열어둔 이전 토큰의 편집기는 업데이트 후 최신 원본을 다시 열어야 한다.
NC base 레이아웃을 사용해 세션 만료 시 자동 로그인 이동으로 편집 화면이 닫히지 않게 한다.

충돌·오류가 나면 현재 창을 유지한다. `편집 사본 다운로드`로 변경 내용을 확보한 뒤,
`최신 원본을 새 창에서 열기`로 비교한다. 사본 다운로드는 원본 저장 완료 처리를 하지 않는다.
응답 유실 시 서버 반영 여부를 알 수 없으므로 최신 원본을 확인한다. 이전 ETag로 재시도하면
이미 반영된 저장을 덮어쓰지 않고 충돌 처리된다. 서버 저장 후 편집기 통지만 실패한 경우도 구분해 표시한다.

열람 전용은 호스트의 원본 저장을 금지한다. 현재 SDK에는 엔진 자체 read-only 설정이 없어
로컬 편집·사본 다운로드는 가능하다. 서버는 실제 권한을 다시 검사한다.
일반 키 입력의 dirty는 Studio 이벤트를 호스트에 연결한다. 호스트는 dirty·저장 중·실패·사본 다운로드
이후 보수적인 종료 경고를 추가한다. P7에서는 Studio 공통 백업을 끄고 사용자가 선택한
파일 ID별 브라우저 초안 기능을 사용한다. 모든 키 입력의 즉시 디스크 보존을 보장하지 않는다.

손실 보고·실제 export 바이트의 구조 왕복 검사를 적용하며, 차이 또는 검사 실패 시 원본 저장을 차단한다. 화면에는 시험 단계와
원본 손실 가능성을 표시한다. 중요한 문서는 Nextcloud에서 사본을 만든 뒤 사용한다.
검증 범위와 증거는 [P3 보고서](docs/P3-report.md)를 참조한다.

## P4 Files 액션·화면 UX

기존 P1 Docker 환경에서는 `./tools/run-p4.ps1 -SkipP1`, 깨끗한 환경에서는
`./tools/run-p4.ps1`로 실행한다. Files 액션 IIFE 번들과 편집기, PHP 설치·문법 검사,
루트·하위 경로 × Chromium·Firefox의 Files 메뉴·저장·목록 갱신 시험을 수행한다.
입력은 `test_samples/public/`의 원본을 복사한 `rhwp-p2` 시험 파일이다.

읽기 가능한 `.hwp`/`.hwpx` 단일 파일의 작업 메뉴에 `RHWP로 열기`가 나타난다.
대소문자를 구분하지 않으며 폴더·다중 선택·미지원 확장자에는 표시하지 않는다.
새 창이 열리지 않으면 브라우저 팝업 설정을 확인한다. 파일 ID는 URL 생성기에 전달하며,
편집기의 최초 API 조회가 로그인 세션·권한·실제 문서 형식을 다시 검사한다.
`편집`/`열람 전용` 표시는 서버 메타데이터를 따른다.

저장 성공 시 동일 오리진 BroadcastChannel에 파일 ID만 알린다. 원래 Files 창은
현재 로그인 세션의 DAV 메타데이터를 다시 읽고 `files:node:updated` 이벤트로 행을 갱신한다.
앱의 내용 SHA-256 기반 ETag를 DAV ETag로 대체하지 않는다. 알림을 사용할 수 없거나 놓친 경우
Files 창에 포커스가 돌아오면 다시 조회한다. 열린 파일이 이동·삭제·접근 회수되었으면 자동 갱신을
건너뛴다. 이 경우 Files를 직접 새로고침한다. 저장 직후 새로 만든 Files 창은 자체 목록 조회를 사용한다.

새 창 또는 Studio 안의 Esc는 편집 창을 닫지 않는다. 모달의 닫기 버튼에 포커스가 있을 때는
Esc로 닫기를 요청할 수 있다. 변경 후 창 닫기·새로고침의 브라우저 경고에서 취소하면 편집을
계속할 수 있다. `새 창에서 로그인`으로 재인증하고 기존 창에서 저장을 재시도할 수 있다.
`Files 목록을 새 창에서 열기`·`최신 원본을 새 창에서 열기`는 현재 편집 화면을 유지한다.
오류 상태에는 접근 가능한 상태 메시지·복구 링크를 제공한다. 엔진 자체 read-only와
복잡한 문서의 전체 무손실 보증은 미지원이며, P5 저장 안전성 검사의 범위는 아래를 따른다.
P7에서 대형 모달과 기본 파일명 열기를 추가했다. 기존 새 창 동작은 유지한다.

실제 결과와 스크린샷은 [P4 보고서](docs/P4-report.md)에 기록한다.

## P5 저장 안전성과 지원 범위

```powershell
./tools/run-p5.ps1 -SkipP1
```

고정 SDK는 그대로 사용하고, 자체 호스팅 Studio 빌드에 보고서 포함 export와 dirty 구독을 추가했다.
원본 업로드 전에 `ContentLossReport`와 바이트를 같은 export 결과에서 검사한다.
HWP `exportHwpVerify()`의 페이지 수 검사와 함께, 실제 export 바이트를 별도 문서로 재로드하여
텍스트·글꼴·서식·섹션·개체 속성·그림 바이트를 비교한다. 차이, 미지원 개체, 검사 실패 시 원본을 저장하지 않는다.
본문 글자 위치 100,000개를 넘는 문서도 검사 비용 한도로 원본 저장을 차단한다.

손실 보고서가 0건이어도 표의 여백·배치나 HWPX 서식이 바뀌는 사례가 있어 구조 검사로 차단한다.
이 검사는 입력 파싱에서 이미 사라진 모든 내용이나 한컴에서의 외관 동일성을 보증하지 않는다.
암호화·DRM·배포·서명 및 사용자 제목 등 보존 미검증 HWPX 속성이 있는 문서는 서버에서도 수정하지 못한다.
열기 자체가 거절되는 보호 컨테이너도 있다.

저장 차단·충돌·실패 시 dirty/draft를 유지한다. 편집 사본 다운로드는 원본과 내용·서식이 다를 수 있으며
Nextcloud 원본 저장 완료로 처리하지 않는다. 중요한 실문서는 Files에서 사본을 만든 뒤 시험한다.
[P5 보고서](docs/P5-report.md)와 [공개 코퍼스](test_samples/public/p5/README.md)에 검사 지표와 미검증 범위를 기록한다.

`자동 저장 (30초마다)`을 켜면 dirty인 문서만 같은 저장 함수로 저장한다. 기본값은 꺼짐이며
새로 열 때마다 직접 켠다. 저장 중에는 입력·중복 요청을 막고, 실패·충돌·안전성 차단이 나면
자동 저장을 중지한다. 수동으로 재시도하거나 문제를 해결한 뒤 다시 켤 수 있다.
자동 저장 중에는 입력을 잠시 막고, 완료 후 편집 중이던 입력에 포커스를 돌려준다.

RHWP의 `파일 → 다른 이름으로 저장`을 누르면 폴더 선택 모달이 열린다.
폴더를 탐색하거나 검색하고 HWP/HWPX 확장자의 파일 이름과 형식을 선택해 저장한다.
같은 이름의 파일은 모달 안에서 **덮어쓰기**를 눌러 확인한 경우에만 교체한다.
서버는 폴더·파일 권한과 확인 시점의 대상 ID·ETag를 다시 검사하며, 그 뒤 변경된 파일은 412로 거절한다.
읽기 공유 파일도 자신의 폴더에
생성 권한이 있으면 사본을 만들 수 있다. 새 파일이 검증된 뒤 URL·파일명·revision·저장 대상을
새 ID로 전환하므로 이후 수동/자동 저장은 사본에 반영된다. 이 기능에도 손실·구조 검사를 적용한다.
형식 변경은 P7의 안전성 검사를 통과한 경우에만 지원한다. 실패한 저장은 대상 파일의 반영 여부·완전성을 확인해야 한다.
새 사본이 기존 Files 목록에 바로 보이지 않으면 해당 폴더 목록을 새로고침한다.

기존 개발 앱 `rhwp`에서 변경할 때는 편집 창을 닫고 `occ app:disable rhwp` 후
새 폴더에 설치하여 `occ app:enable nc-rhwp-editor`를 실행한다. 두 앱을 동시에 활성화하지 않는다.
기존 Files 화면도 새로고침하여 새 앱의 파일 액션을 불러온다.
원본 사용자 파일은 이동하지 않는다. 기존 `rhwp` 설정과 AppData 복구본은 그대로 보존되며
새 앱으로 자동 이전되지 않는다. 사용자 지정 `max_document_bytes`는 관리자 검토 후 새 ID에 설정한다.
이 저장소의 Docker 설치 스크립트는 이전 개발 앱을 비활성화하고 새 앱을 설치한다.

## 시험 범위와 한계

- SDK 계약: 실제 고정 소스의 upstream 테스트 + export 계약 검사. Studio 브라우저 E2E와 구분한다.
- PHP: 앱 문법/부트스트랩·설치/비활성화/재활성화/제거/재설치 및 OCP 파일 API.
- 계정 A/B: 원본 복사본으로 읽기 공유, 수정 공유, 미공유 조회, 공유 회수를 검증한다.
- 샘플: 사용자 제공 3개는 로컬 전용이다. [fixture 목록](tests/fixtures/README.md) 참조.
- 브라우저 RPC/CSP/폰트/WASM: P1에서 Chromium·Firefox 및 루트·하위 경로 조합을 검증한다.
- P2: 실제 세션/CSRF/ACL, 루트·하위 경로 × Chromium·Firefox, 충돌·경쟁 저장,
  별도 프로세스 외부 쓰기 차단, 저장 후 실패 주입·원본 복원·복구본, versions 기록을 검증한다.
- P3: 8개 포맷/브라우저/경로 조합의 실제 편집·원본 저장·재열기, 입력/중복 저장 차단,
  충돌·네트워크·세션 만료·잘못된 성공 응답에서 원본/draft 보존과 종료 경고를 검증했다.
  동일 native ETag의 다른 바이트를 구분하는 서버 revision 회귀 검사도 통과했다.
- P4: Files 메뉴에서 새 창 열기·편집·저장·목록 수정 시간 갱신 8개 조합, 권한 표시·액션 조건·
  오류 접근성·Esc/창 닫기/새로고침 경고 취소·포커스 재조회와 최종 오류 안내 4개 묶음을 검증했다.
  최종 편집기로 P3 전체 회귀도 재통과했다. [P4 보고서](docs/P4-report.md)에 로그·제약을 기록했다.
- P5: 보고서·실제 바이트 재로드·구조 검사, 실제 암호 문서 차단, A/B 편집 충돌·응답 유실,
  Ctrl+S·dirty·사본 생성·자동저장과 실패 시 중지를 검증했다. [P5 보고서](docs/P5-report.md) 참조.
- 복잡한 문서 무손실 왕복, 공유 DB/Redis를 사용하는 다중 NC 노드, 강제 종료 복구, S3는 아직 미검증이다.

실행 결과는 [P0 검증 보고서](docs/P0-report.md)에 기록한다. 미실행은 통과로 간주하지 않는다.

## 라이선스

앱 소스는 [MIT](LICENSE), RHWP는 [MIT](licenses/RHWP-MIT.txt)이다. RHWP의 라이선스 및
서드파티 고지는 `upstream.lock.json`으로 원본 해시를 확인한다.
P1 번들에는 업스트림 고지와 확보한 폰트 라이선스도 포함한다.
배포 SBOM과 npm·Cargo·CanvasKit 내부 및 폰트 고지는 P6 설치 후보에 포함한다.
[고지 안내](licenses/NOTICE.md)와 [검증 보고서](docs/P6-notices.md)에 원문 출처·선택한 대안 라이선스·
고지 수집 범위를 기록한다. 패키징은 고지 누락·해시 불일치 시 실패하며,
`RELEASE-STATUS.json`의 고지 완료와 운영 릴리스 상태를 구분한다.

## P6 설치 후보와 운영 준비

현재 산출물은 **0.0.1 설치 후보(candidate)**다. 정식 서명·태그 및 운영 지원 선언은
[릴리스 체크리스트](docs/P6-release-checklist.md)의 잔여 게이트 이후 진행한다.
P6 실행 증거와 미검증 항목은 [P6 보고서](docs/P6-report.md)를 참조한다.

```powershell
# 깨끗한 환경: P1 빌드부터 P2~P5 전체 회귀와 P6 실행
./tools/run-p6.ps1
# 이미 P1 빌드·시험 서버와 공개 코퍼스가 준비된 환경
./tools/run-p6.ps1 -SkipP1
# 같은 소스로 P2~P5를 방금 검증한 경우만 중복 회귀 생략
./tools/run-p6.ps1 -SkipP1 -SkipRegression
```

`artifacts/nc-rhwp-editor-0.0.1-candidate.tar.gz`와 옆의 `.sha256`가 결과다.
압축 내부 최상위 폴더는 `nc-rhwp-editor`이며, PHP·JS·WASM·36개 폰트와
라이선스, `SBOM.cdx.json`, `MANIFEST.sha256`, 앱 소스·빌드 스크립트를 포함한다.
개발 도구와 비공개 샘플, `.env`는 런타임에 필요하지 않고 패키지에 넣지 않는다.
대응 소스·빌드 도구·시험 코드는 `SOURCE.tar.gz`에 포함하고 웹 루트 밖에 풀어 사용한다.
최종 후보는 Docker 의존성과 P6 환경 준비 후 `./tools/run-reviewed-release.ps1`로 재빌드·NC 33~35/P7 시험·패키지 대조를 함께 실행한다.
`npm run package`는 같은 빌드의 시험 증거를 요구한다. P6 설치 시험의 `--provisional` 후보는 최종 검증 대상이 아니다.
내장 공통 문서 이력은 비활성화했으며, 중첩 개체의 저장 제한과 기존 이력/복구본 정리 절차는 [검토 수정 보고서](docs/review-fixes-2026-10-19.md)를 따른다.
실행 가능한 PHP 시험 코드를 앱 정적 경로에 노출하지 않는다. Node/Rust는 설치 서버에 필요 없다.

검증용 NC 35 서버에서 웹 서버 계정으로 실행한다.

```sh
sha256sum -c nc-rhwp-editor-0.0.1-candidate.tar.gz.sha256
tar -xzf nc-rhwp-editor-0.0.1-candidate.tar.gz -C /var/www/nextcloud/custom_apps
cd /var/www/nextcloud/custom_apps/nc-rhwp-editor
sha256sum -c MANIFEST.sha256
cd /var/www/nextcloud
php occ upgrade
php occ app:enable nc-rhwp-editor
```

실제 설치 경로와 소유권은 서버에 맞춘다. NC 33~35·PHP 8.3~8.5를 의존성으로 선언하며,
실행한 PHP는 8.5.10·8.4.19·8.4.22이다. PHP 8.3 독립 실행, 실제 이전 정식 릴리스로부터의
마이그레이션은 아직 검증하지 않았다. 업데이트 전 열린 편집기를 닫고 DB·데이터·설정·앱을
함께 백업한다. 기존 개발 앱 `rhwp`에서의 전환 절차는 P5 설명을 따른다.
업데이트에서는 앱을 비활성화한 뒤 기존 앱 폴더를 웹 루트 밖에 보관하고 빈 경로에
새 패키지를 푼다. 이전 폴더에 그대로 덮어 풀어 오래된 실행 파일·자산을 남기지 않는다.

P6는 독립 볼륨의 Nextcloud **Primary S3 경로**와 HTTPS 역방향 프록시 `/nextcloud`를
검사한다. 실제 스토리지 Garage 2.4.1 공식 이미지와 보조 에뮬레이터 S3rver 3.7.1을
각각 별도 Nextcloud에 연결한다. Garage 단일 노드 결과를 AWS/MinIO·다중 NC 검증으로 확장하지 않는다.
S3 서버와 프록시는 호스트 포트를 공개하지 않는다. 전체 시험환경 중지는
`docker compose -f compose.yaml -f compose.p1.yaml -f compose.p6.yaml down`이며 볼륨은 남긴다.
P6 S3 볼륨에만 objectstore를 설정한다. **기존 로컬 데이터 볼륨에 Primary Storage 설정을
나중에 적용하는 방식으로 데이터를 이전하면 안 된다.**
Garage 시험만 별도 재현할 때는 동일 빌드·공개 코퍼스·설치 후보가 준비된 환경에서
`./tools/run-p6-garage.ps1`을 실행한다. Compose의 Garage 키와 RPC secret은 공개된
시험 전용 값이므로 운영 설정에 복사하지 않는다.

### 복구와 문제 해결

- `412`: 최신 원본을 새 창에서 확인하고 편집 사본을 확보한다. 이전 revision으로 강제 덮어쓰지 않는다.
- `423`: 다른 쓰기가 끝난 뒤 재시도한다. 충돌을 피하려고 파일 잠금을 끄지 않는다.
- `413`/메모리 오류: `max_document_bytes`, PHP 메모리, 웹 서버 요청 제한을 함께 검토한다.
  기본 16 MiB는 방어선이며 브라우저 지원 크기 측정값이 아니다.
- `503 write_guard_unavailable`: 검증 이벤트가 완료되지 않아 쓰기를 거절한 상태다.
  서버 로그와 스토리지·versions 오류를 먼저 확인한다. 가드를 제거하지 않는다.
- 자산 404/빈 편집기: 배포 폴더 이름·MANIFEST·프록시의 webroot·HTTPS 헤더를 확인하고
  PHP OPcache/라우트 캐시를 갱신한 뒤 Files와 편집 창을 새로 연다.
- 저장 실패·응답 유실: 현재 창에서 사본을 확보한다. 원본 재조회로 반영 여부를 확인하고
  자동저장은 문제를 해결한 후 다시 켠다.

관리자 복구본은 Nextcloud AppData의 `nc-rhwp-editor/recovery`에 저장된다.
로그의 `recoveryId`는 `<fileId>-<무작위 식별자>`이며 문서 내용은 로그에 남기지 않는다.
해당 사용자의 원본을 먼저 별도 보관하고, 복구본 바이트·형식과 현재 파일 revision을
확인한 다음 Nextcloud Filesystem/관리 도구로 새 파일에 복구해 비교한다.
Primary S3에서는 실제 파일 경로를 추측해 bucket 객체를 직접 수정하지 않는다.
`save_failed_original_restored`는 바이트 복원이 확인된 경우이며,
`save_failed_recovery_retained`는 원본 상태를 확인해야 하는 경우다.
관리자 복구본의 자동 만료는 아직 없다. 브라우저 초안은 아래 P7 기능을 사용한다.

### 미리보기·초안·형식 변경 (P7)

- 파일명 클릭 또는 `RHWP 미리보기·편집`에서 모달을 연다. 닫기 버튼은 미저장 내용을 확인하고, 작업 중에는 닫기를 거절한다. 작업 메뉴의 새 창 열기도 사용할 수 있다. 다른 앱의 기본 열기 액션과 경쟁할 경우 Nextcloud의 우선순위를 따른다.
- 파일 메뉴에서 `이 브라우저에 복구 초안 보관`을 켜면 30초마다 안전성 검사를 통과한 편집 내용을 IndexedDB에 보관한다. 서버 자동 저장과 별개이며 기본 꺼짐이다. 같은 사용자·설치 경로·파일에서 다시 열면 초안을 선택해 복구하거나 삭제한다. 7일이 지난 초안은 조회 시 삭제하며 파일별 최근 10개를 보관한다. 여러 창의 초안은 독립적으로 유지한다.
- 복구는 Nextcloud에 저장하지 않는다. 이전 ETag로 저장을 요청하므로 원본이 바뀌었으면 충돌로 거절한다. 최신 원본을 확인하거나 다른 이름으로 저장한다. 실제 서버 저장 성공 후 해당 편집 창과 복구에 사용한 초안을 정리한다.
- 초안은 이 브라우저 프로필에 남는다. 공용 컴퓨터에서는 기능을 끄고 남은 초안을 삭제한다. 브라우저 저장 공간 부족·차단·비공개 모드 또는 안전성 검사 실패 시 보관이 중지될 수 있다. 서버 백업을 대체하지 않는다.
- 다른 이름으로 저장에서 HWP/HWPX를 선택한다. 내용·서식 검사를 통과해야 서버에 저장한다. HWP→HWPX의 비활성 무늬 값 오탐을 보정했으며, 공개 HWP 8개와 8개 브라우저 환경에서 실제 변환 저장·재열기·편집·재저장을 확인했다. 복잡한 실문서 일부는 기존 개체 검사에서 계속 차단하며 모든 문서의 무손실 변환을 보장하지 않는다. [변환 검증 범위](docs/hwp-hwpx.md).

재현: `./tools/run-p7.ps1`. 변경 파일·실제 판정·제한은 [P7 보고서](docs/P7-report.md)를 참조한다.

### 썸네일·DOC·PDF·인쇄 (P7-06~08)

파일 메뉴에서 현재 편집 내용의 첫 페이지를 PNG 썸네일로 다운로드한다(긴 변 최대 320px).
서버에서 미리 계산하는 Files 목록 썸네일 공급자는 포함하지 않는다.
`Word 호환 DOC 다운로드 (HTML 기반)`는 Word에서 열 수 있는 HTML 문서를 `.doc`로 내려받는다.
바이너리 DOC/DOCX가 아니며 고급 서식·개체가 달라질 수 있다.

`PDF로 내보내기…`에서 안내를 확인하고 브라우저 인쇄 창의 **PDF로 저장**을 선택한다.
`인쇄…` 또는 Ctrl+P(macOS: ⌘P)는 문서 전체의 인쇄 미리보기를 연다.
미리보기의 인쇄 버튼에서 프린터를 선택한다. 팝업이 차단되면 허용 후 다시 시도한다.
모든 출력은 현재 편집 내용을 사용하며 Nextcloud 저장 완료로 처리하지 않는다.
취소·실패해도 원본과 미저장 편집·복구 초안을 유지한다.

재현: `./tools/run-p7-output.ps1`. 검증 범위는 [출력 기능 보고서](docs/P7-output-report.md)를 참조한다.

### 로컬 글꼴 불러오기 (P7-09)

파일 메뉴의 **로컬 글꼴 불러오기…**에서 설치된 글꼴을 감지하거나 TTF/OTF 파일을 선택한다.
설치 글꼴 목록은 Chrome/Edge에서 사용자 클릭과 브라우저 허용 뒤에 조회한다.
Firefox는 현재 문서 글꼴 후보 확인을 지원하며, 직접 TTF/OTF 파일을 선택할 수도 있다.
파일은 서버에 보내거나 원본 HWP/HWPX에 포함하지 않고 현재 창에서만 사용한다. 다시 열 때는 다시 선택한다.
파일당 16 MiB, 한 창에서 최대 16개·합계 64 MiB이며 TTC/WOFF는 지원하지 않는다.

불러온 글꼴은 편집기의 글꼴 선택 목록에서 적용한다. 불러오기만으로 문서가 저장되지는 않는다.
인쇄에도 현재 파일 글꼴을 사용한다. **불러온 글꼴·감지 기록 지우기**는 표시용 자원과 브라우저 감지 기록을 지우며,
문서에 적용한 글꼴 이름과 미저장 편집 내용은 유지한다. 같은 글꼴이 없으면 대체 글꼴로 표시될 수 있다.
재현: `./tools/run-p7-fonts.ps1`. [구현·검증 범위](docs/P7-fonts-report.md).
