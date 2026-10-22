# PLAN.md — RHWP 기반 Nextcloud HWP/HWPX 편집 앱 구현 계획

- 2026-10-22: 최대 100 MB 요청에 맞춰 설정 상한을 100 MiB로 확대(기본 16 MiB 유지). PHP 경계 시험·배포 안내 추가. 실제 대형 문서 및 신규 빌드·PHP 시험 미검증. 상세: [100 MiB 변경 기록](docs/100-mib-limit.md).
- 2026-10-22: 파일 열기 `503 invalid_size_configuration` 원인 확인(설정값 200000000이 64 MiB 상한 초과). 오류 안내와 진단 문서·E2E 시나리오 보완. 기존 단위 테스트 47개 통과, 신규 빌드·PHP·E2E 미검증. 상세: [진단 기록](docs/meta-503-2026-10-22.md).

> 문서 버전: 0.1 / 2026-10-17  
> 대상: **Nextcloud 35** · RHWP v0.8.7 / `main` SHA `1a76570e833917d15817415a53c09ad61ab3203f`  
> 전제: 별도 문서 서버 없음, 서버측 Nextcloud Filesystem API 사용, 세션 인증, 자체 호스팅 RHWP Studio  
> 상태: **P0~P5 로컬 Docker 검증 완료 / P6 설치 후보·전체 회귀·Garage Primary S3/프록시 검증 PASS / 배포 고지 보완 완료 / 추가 운영 게이트 잔여**
> 실행 규칙: [AGENT.md](./AGENT.md)

## 1. 목적과 성공 정의

**사용자 흐름**: Files 앱에서 `.hwp`/`.hwpx` 선택 → `RHWP로 열기` → 새 창 또는 모달 → 편집 → `Nextcloud에 저장` → 원본 파일 갱신. 사용자 세션·파일 ACL·버전 관리 및 Nextcloud 스토리지를 그대로 사용한다.

**MVP 성공 조건**:
- NC 35에서 설치/활성화/비활성화 가능한 표준 Native PHP App 완성.
- 외부 편집 서버·외부 Studio 호출·별도 API Key/앱 비밀번호 없이 동작.
- HWP/HWPX 열람·기본 편집·원본 포맷 저장이 모두 가능.
- 파일 접근 권한과 `If-Match` 충돌 검사를 우회할 수 없음.
- 서버 저장 실패 시 RHWP dirty/복구 draft가 삭제되지 않음.
- 내용 손실 가능성이 있는 문서가 경고 없이 원본을 덮어쓰지 않음.
- 테스트 결과와 지원 범위, 미지원 기능을 README에 공개.

## 2. 확인 사실·제약·구현 판단

| 항목 | 근거 | 판단 |
|---|---|---|
| 브라우저 임베딩 | `@rhwp/editor` `createEditor()` | 추가 문서 편집 서버 불필요 |
| HWP/HWPX 열기 | `loadFile(buffer, filename)` | 가능 |
| HWP/HWPX 쓰기 바이트 | `exportHwp()`, `exportHwpx()` | 가능 |
| 호스트 저장 완료 | `notifySaved()` | 가능, 업로드 성공 후 호출 |
| RHWP embed 모드 | `?chrome=embed` | Nextcloud가 파일 수명주기 소유 |
| 브라우저 파일 직접 NC Filesystem 호출 | NC Filesystem API는 PHP | 불가능, 앱 컨트롤러 경유 |
| API Key 자동 주입 | 로그인 세션 + `@nextcloud/axios` | Key 발급 불필요 |
| 자동 저장/일반 dirty 이벤트 | 공개 SDK 제한을 P5 자체 호스팅 빌드 연결로 보강 | 사용자 선택 30초 자동저장, 실패 시 중지 |
| Ctrl+S | embed 모드에서 로컬 저장 방지 | P5에서 iframe·호스트 NC 저장 연결 |
| 손실 없는 모든 문서 저장 | serializer의 내부 loss reporting 존재 | 보장 안 됨; 검증·차단 필요 |
| NC 33/34 | `@nextcloud/files` 4.x가 33+ 지원 | NC 전체 앱 하위호환 별도 검증 |

## 3. 단계별 개발 로드맵

각 단계의 **Exit Gate**를 충족한 뒤 다음 단계로 진행한다. 상태 표기: `[ ]` 미착수, `[~]` 진행, `[x]` 검증 완료, `[!]` 차단.

### P0 — 업스트림 고정 및 개발환경 준비

**목표**: 재현 가능한 소스·빌드 환경을 확보하고 API 가정을 고정한다.

- [x] P0-01 별도 Nextcloud 앱 저장소를 만들고 PHP/Node/Rust/CI 구성.
- [x] P0-02 RHWP Studio, SDK, WASM의 서로 호환되는 태그/커밋/lockfile/SHA 기록.
- [x] P0-03 실제 RHWP `npm/editor`에서 `createEditor`, `loadFile`, `exportHwp(x)`, `notifySaved` 계약 테스트 확인.
- [x] P0-04 NC 35 테스트 인스턴스 구축: 로컬 스토리지 + 계정 A/B + 공유 권한 시나리오.
- [x] P0-05 NC 35에 맞는 PHP 버전·앱 엔트리포인트·`@nextcloud/files` 4.x 타입·파일 권한 API 검증.
- [x] P0-06 HWP/HWPX 테스트용 문서 코퍼스 준비(재배포 가능한 fixture와 민감 자료 분리).

**산출물**: 프로젝트 skeleton, 의존성 고정표, 빌드 재현 절차, 테스트 fixture 목록.  
**Exit Gate**: 깨끗한 개발환경에서 동일 RHWP SDK/Studio/WASM을 재현 빌드할 수 있으며 NC 35 빈 앱을 설치/제거할 수 있음.

**2026-10-17 실행 결과: PASS.** [P0 검증 보고서](docs/P0-report.md),
[고정 입력/SHA](upstream.lock.json), [재현 절차](README.md).
Docker에서 SDK 계약 33개, strict TS 빌드, Rust WASM/Studio 빌드 및 NC 35 앱
설치·제거·재설치를 확인했다. A/B 공유 권한 assertion 16개를 새 NC 볼륨에서도,
별도의 공개 fixture 전용 마운트에서도 통과했다. 공개 HWP/HWPX 기본 문서 2개와 로컬 전용
사용자 문서 3개를 분리했다. 원격 GitHub CI, 실제 브라우저 임베딩과 문서 편집 E2E,
복잡한 문서 무손실 왕복은 미검증이다. P1에서 PWA/CSP/경로를 격리한 뒤 배포한다.

### P1 — RHWP Studio 자체 호스팅 PoC (최우선 기술 게이트)

**목표**: 외부 사이트/서비스 없이 NC 웹 서버에서 RHWP iframe 실행.

- [x] P1-01 RHWP WASM 빌드 또는 검증된 릴리스 자산 확보 및 라이선스 조사.
- [x] P1-02 RHWP Studio Vite 빌드: JS/CSS/WASM/폰트 포함, 외부 웹폰트 비활성화.
- [x] P1-03 서비스워커·PWA scope 및 절대 `/rhwp/` 경로를 NC용으로 수정/배제.
- [x] P1-04 NC 앱의 `/studio` 셸과 정적 자산 URL 구현(서브디렉터리 설치 고려).
- [x] P1-05 `@rhwp/editor`에 **자체 호스팅 `studioUrl`과 `?chrome=embed` 명시**.
- [x] P1-06 파일 입력용 PoC: 로컬 테스트 fixture를 `loadFile()`하고 HWP/HWPX로 내보내기.
- [x] P1-07 Chromium·Firefox에서 iframe RPC/CSP/WASM/폰트 로딩 확인.
- [x] P1-08 외부 네트워크 요청 0건, `file:`/opaque origin 미사용 확인.

**산출물**: NC 내 호스팅된 RHWP Editor PoC, 빌드 스크립트, 브라우저 검증 로그.  
**Exit Gate**: NC 안에서 HWP 및 HWPX 각각 열기→편집→export가 되고, 외부 서버 호출 없이 동작. 루트·서브디렉터리 설치에서 자산 404/CSP 에러 없음.

**2026-10-17 실행 결과: PASS.** [P1 검증 보고서](docs/P1-report.md),
[라이선스 조사](docs/P1-licenses.md), [재현 스크립트](tools/run-p1.ps1).
NC 35의 인증 셸 `/studio`와 로컬 문서 PoC `/poc`를 구현했다.
Docker의 HTTPS 환경에서 Chromium·Firefox × 루트·`/nextcloud` × HWP·HWPX
8개 조합의 키보드 편집·export·재열기, 원본 텍스트/fixture 보존을 확인했다.
각 브라우저/설치 조합에서 외부 요청·CSP 오류·실패 자산 응답·서비스워커 등록은 0건이었다.
Nextcloud 원본 저장, 복잡한 문서 무손실 보증, 원격 GitHub CI 및 전체 배포 라이선스 완성은
이번 통과 범위가 아니며 P2 이후의 게이트로 남긴다.

### P2 — Nextcloud FileController 및 인증·권한 구현

**목표**: Filesystem API로 로그인 사용자 파일을 안전하게 읽고 저장한다.

- [x] P2-01 `appinfo/info.xml`, `routes.php`, 기존 `Application.php` 자동 DI 및 컨트롤러 구축.
- [x] P2-02 `IUserSession`으로 현재 로그인 사용자 확인, 비로그인 요청 거절.
- [x] P2-03 `IRootFolder->getUserFolder(uid)->getById(fileId)`로 사용자에게 보이는 파일만 조회.
- [x] P2-04 파일인지, 확장자·형식 허용 여부, 읽기/쓰기 권한 검사.
- [x] P2-05 `GET .../meta` JSON 응답 및 ETag·파일명·권한 플래그 제공.
- [x] P2-06 `GET .../content` 바이너리 전송 구현. `no-store`, 메모리·파일 크기·스트리밍 검토.
- [x] P2-07 `PUT .../content` 원본 포맷 필수, raw body, `If-Match` 선행조건 필수 구현.
- [x] P2-08 서버측 per-file 잠금/직렬화 범위 확정 및 **잠금 내 재검증→쓰기→새 ETag 반환** 구현.
- [x] P2-09 실패 시 `401/403/404/412/423/428/413/415/422/5xx` 응답과 API error code 정리.
- [x] P2-10 CSRF 유효/무효, 읽기전용 사용자, 공유·권한 회수, 파일 삭제/이동, 다른 사용자의 fileId 등 공격 테스트.
- [x] P2-11 기존 write 이벤트·versions 기록·파일 캐시/ETag 갱신 경로 검증. 실제 알림 화면은 P4/P6 미검증.

**산출물**: PHP FileController/DocumentService, API 계약 테스트, 권한 위협 모델.  
**Exit Gate**: 무권한 읽기/쓰기 0건, stale If-Match 덮어쓰기 0건, 동시 저장 실패/재시도 시 원본 온전함 확인. 파일 백엔드 우회 없는 Node API 구현.

**실행 결과 (2026-10-17)**: [P2 보고서](docs/P2-report.md).
기존 P1 Docker 환경에서 `./tools/run-p2.ps1 -SkipP1` 전체 재현 PASS.
Chromium·Firefox × 루트·하위 경로에서 세션/CSRF/ACL·HWP/HWPX 실제 bytes 저장·재로드,
경쟁 저장 200/423·이전 ETag 재시도 412·공유 회수/이동/삭제 후 접근 검사를 통과했다.
별도 PHP Node writer의 잠금 차단, 쓰기 후 실패 주입·원본 SHA-256 복원·영속 복구본,
NC versions 기록도 확인했다. 원본 `test_samples/public/`은 변경하지 않았다.
외부 shared 잠금 중첩 대신 NC pre-write 공개 이벤트 내 재검증을 사용한다.
분산 NC/Redis/S3·물리 스토리지 장애·강제 종료 및 복잡한 문서 무손실은 P5/P6 미검증이다.
후속 P3에서 NC 저장 UI를 연결했다. 아래 P3 결과를 참조한다.

### P3 — RHWP↔NC 열기·저장 통합 (MVP 핵심)

**목표**: RHWP Editor와 NC FileController를 한 사용자 흐름으로 연결한다.

- [x] P3-01 `nextcloud-file-client.ts`: `@nextcloud/axios`, `generateUrl`, 바이너리/ETag 처리.
- [x] P3-02 `rhwp-adapter.ts`: `createEditor`, `loadFile`, format별 export, `notifySaved`, destroy.
- [x] P3-03 저장 대상 형식은 서버 메타데이터 기준으로 선택(HWP→HWP, HWPX→HWPX).
- [x] P3-04 사용자용 명시적 `Nextcloud에 저장` 버튼 + 진행·완료·에러 UI.
- [x] P3-05 읽기전용 UI/저장 금지, 버튼 중복 클릭, 네트워크 실패/세션 만료 대응.
- [x] P3-06 `If-Match` 충돌 시 원본 유지 + 재열기·복사 저장 대안 표시.
- [x] P3-07 PUT 성공 응답 및 새 ETag 확인 **이후에만** `notifySaved()`.
- [x] P3-08 열기·편집·저장·재열기 시나리오를 HWP/HWPX 각 1개 이상에서 E2E 실행.
- [x] P3-09 RHWP draft/dirty 상태 유지 조건과 창 종료 경고 검증.

**산출물**: 실제로 동작하는 HWP/HWPX 수동 저장 편집기.  
**Exit Gate**: NC 로그인 사용자가 파일을 수정해 원본에 저장하고 다시 열어 변경 내용 확인. 실패/충돌 시 NC 원본 무변경 및 draft 유지 확인.

**2026-10-17 실행 결과: PASS.** [P3 보고서](docs/P3-report.md),
[재현 스크립트](tools/run-p3.ps1). Docker의 Chromium·Firefox × 루트·`/nextcloud` ×
HWP·HWPX 8개 조합에서 실제 키보드 편집·원본 형식 저장·재열기/재export를 확인했다.
저장 중 입력·중복 PUT 차단, 성공 이후에만 dirty/draft 정리, 실제 stale 충돌,
통신 차단·401·500·잘못된 성공 응답·세션 만료에서 원본/초안 보존, 사본 다운로드와
새로고침 경고 취소, 읽기전용·타인 파일 차단을 통과했다. 외부 요청·CSP 오류·Studio 실패 자산은 0건이다.
NC Local의 동일 시각·크기 쓰기 ETag 재사용을 재현해 내용 SHA-256을 포함한 앱 revision으로 보강했다.
NC base 레이아웃을 사용해 세션 만료 시 편집 화면이 자동으로 닫히지 않도록 했다.
서버 토큰 변경 후 P2 전체 PHP/API/versions/이동·삭제·공유 회수 회귀 시험도 재통과했다.
일반 dirty/종료 경고와 idle draft는 Studio가 담당한다. 즉시 백업·파일 ID별 복구 UX,
복잡한 문서 무손실/저장 차단, Ctrl+S 호스트 연결, S3/분산 NC는 P5/P6 미검증이다.
읽기전용은 원본 저장을 차단하며 SDK 제약으로 로컬 편집·사본 다운로드는 가능하다.
후속 P4 Files 액션·UX도 완료했다. 아래 결과를 참조한다.

### P4 — Files 앱 파일 액션 및 화면 UX

**목표**: Nextcloud Files에서 자연스럽게 RHWP 편집기를 연다.

- [x] P4-01 `@nextcloud/files` 4.x의 **NC 35용 실제 `IFileAction` 시그니처** 확인.
- [x] P4-02 `.hwp`/`.hwpx`에만 `RHWP로 열기` 액션 노출(읽기 권한 고려).
- [x] P4-03 File ID를 통해 `/editor/{fileId}` 새 창 실행 및 최초 파일 메타데이터 조회.
- [x] P4-04 현재 사용자의 write 권한에 따라 `열람 전용` 또는 `편집` UI 표시.
- [x] P4-05 `Esc`/창 닫기/새로고침/세션 만료 처리와 저장 상태 경고.
- [x] P4-06 저장 성공 후 Files 목록 갱신 이벤트 또는 최신 메타데이터 조회 검증.
- [ ] P4-07 선택 기능: Nextcloud 스타일 대형 모달. 최초 버전은 **새 창 우선**. 이번 단계 미채택, P7-01로 유지.

**산출물**: 파일 액션 연결, 사용자 UI, 스크린샷·UX 검증 결과.  
**Exit Gate**: Files 목록에서 열기→편집→저장→목록에서 갱신된 파일 상태 확인 가능. 읽기전용과 오류 화면에서 접근성 보장.

**2026-10-17 실행 결과: PASS.** [P4 보고서](docs/P4-report.md),
[재현 스크립트](tools/run-p4.ps1). 고정 `@nextcloud/files` 4.0.0의 실제 공개 타입과
NC 35 Files 이벤트를 사용해 단일 읽기 가능 HWP/HWPX의 새 창 액션을 등록했다.
Docker의 Chromium·Firefox × 루트·`/nextcloud` × HWP·HWPX 8개 조합에서
Files 메뉴→실제 편집→원본 저장→DAV 메타 재조회→목록 행 수정 시간 갱신을 통과했다.
목록 전체 reload 없이 반영되며, 포커스 복귀 재조회도 확인했다. 원본 저장 후 파일 ID만
BroadcastChannel로 알리고 인증된 세션으로 메타데이터를 다시 읽는다.
열람 전용/편집 공유, 잘못된 확장자·다중 선택·읽기 불가·큰 ID 조건, 오류 alert·포커스,
Esc와 실제 새로고침/창 닫기 경고 취소, noopener를 검증했다. 최종 손상 문서·초기 500 오류
안내는 4개 브라우저/경로 조합에서 추가 검증했다. 외부 요청·CSP 위반·RHWP 자산 실패·
브라우저 pageerror는 0건이며 공개 원본 fixture SHA-256도 보존됐다.
최종 편집기에서 P3 전체 저장·실패/재시도·충돌·세션 만료·draft·종료 회귀와 서버 revision
검사도 재통과했다. 선택 모달·엔진 read-only·Ctrl+S·내용 손실 차단·S3/분산 NC는
기존 P5/P6/P7 범위다. 다음 작업은 P5 저장 신뢰성·브리지 보강이다.

### P5 — 저장 신뢰성·RHWP 브리지 보강 (운영 전 필수)

**목표**: 깨진 저장이나 조용한 내용 손실을 방지한다.

**2026-10-18 사용자 승인 범위 확대**: 이번 작업에 앱 ID/배포명 `nc-rhwp-editor`,
같은 형식의 `다른 이름으로 저장`, 선택적 자동저장을 포함한다.
자동저장도 동일한 안전성·revision 검사를 사용하고 실패 시 중지한다.
Save As는 기존 대상을 덮어쓰지 않으며 새 파일 생성 후 현재 저장 대상을 전환한다.

- [x] P5-01 최소 왕복 검증 코퍼스 정의(표·그림·수식·머리말/꼬리말·각주·여러 섹션·폰트·문서 속성).
- [x] P5-02 `exportHwpVerify()` 자기 재로드 결과 사용하되 **무손실 증거로 간주하지 않음**.
- [x] P5-03 SDK의 손실 보고 누락을 확인하고 자체 호스팅 빌드의 최소 API로 artifact·dirty를 연결. SDK/업스트림 소스 변경 없음.
- [x] P5-04 손실·구조 변경·검사 실패 시 원본 및 서버 사본 저장 차단. 경고가 있는 로컬 다운로드 대안 제공.
- [x] P5-05 실제 암호화 HWP/HWPX 생성·암호 열기 검증, 보호 컨테이너 수정 금지.
- [x] P5-06 A/B 두 사용자·두 편집 창의 stale 저장 거절과 실제 NC 잠금 경합을 분리해 검증.
- [x] P5-07 재시도·중복·PUT 중단·commit 뒤 응답 유실·500/507·Node 경계 스토리지 예외/복귀 검증. 물리 장애는 P6.
- [x] P5-08 일반 사용자 편집의 dirty 구독·호스트 종료 경고 구현·검증.
- [x] P5-09 iframe·호스트 Ctrl+S와 embed 기본 방지 동작을 함께 검증.
- [x] P5-10 정의한 문서 텍스트·서식·글꼴·개체 속성·그림 바이트의 구조 회귀 검사.

**산출물**: 저장 안전성 리포트, 포맷별 지원 매트릭스, 필요한 RHWP 패치/PR 또는 어댑터 구현.  
**Exit Gate**: 검증한 샘플에서 조용한 내용 손실 없음. 미지원 파일은 명확한 차단·대안. 동시 저장 시 stale 문서 덮어쓰기 0건.

**2026-10-18 실행 결과: PASS (정의한 공개 코퍼스·로컬 Docker 범위).**
[P5 보고서](docs/P5-report.md), [재현 스크립트](tools/run-p5.ps1),
[코퍼스/지원 지표](test_samples/public/p5/README.md).
14개 개체/형식 검사에서 7개는 정의 지표를 보존하고 7개는 구조·서식 차이로 저장을 차단했다.
손실 보고 0건인 표 배치·HWPX 서식 변경도 실제 export 재로드 비교로 차단한다.
NC가 일반 hook 예외를 삼켜 typed 검증을 건너뛰는 경로는 마지막 write hook에서 물리 쓰기 전에 거절한다.
Chromium·Firefox × 루트·하위 경로에서 Ctrl+S·dirty·A/B 충돌·중단/507·응답 유실,
HWP/HWPX 사본 저장·새 ID 전환·자동저장·실패 중지·편집 포커스 복원을 검증했다.
사본 API의 CSRF·생성 조건·이름 충돌과 별도 PHP 프로세스의 Node 생성 잠금도 통과했다.
최종 앱 ID `nc-rhwp-editor`에서 P2/P3/P4 전체 회귀가 통과했으며 P0 원본 두 파일의 SHA-256을 보존했다.
자동저장은 기본 꺼짐·30초 선택 방식이다. 같은 형식·현재 폴더의 Save As를 지원하며
포맷 변환·다른 폴더 선택·파일 ID별 draft 복구 UX는 후속 범위다.
한컴 외관 대조, HWP의 모든 속성·복합 개체 무손실 보존, 실제 디스크 고갈/강제 종료,
분산 NC/Redis·Primary S3는 미검증이며 P6 운영 준비 게이트로 남긴다.

### P6 — 설치 패키지·회귀 시험·운영 준비

**목표**: 일반 NC 35 인스턴스에 배포 가능한 상태로 만든다.

- [x] P6-01 `appinfo/info.xml` 지원 버전·PHP 요구사항·앱 ID·라이선스 확정. NC 35, PHP 8.3~8.5, MIT; 실행 PHP 8.5.10.
- [x] P6-02 빌드 산출물/36개 폰트 및 CanvasKit 내장 NotoMono 고지/보수적 npm·Cargo·CanvasKit SBOM 포함. 기존 누락 19건 해소, 원문·출처·해시 검증과 변조/누락/버전 변경 차단 적용. [고지 보완 보고서](docs/P6-notices.md).
- [x] P6-03 PHPStan level 5·PHP 단위 6개·TS lint/typecheck/unit 13개·Playwright 및 최종 통합 runner PASS.
- [x] P6-04 tar.gz 설치/개발 버전 업그레이드/비활성화/제거·재설치의 root/subdir/S3rver/Garage 4개 환경 PASS. 실제 이전 정식 릴리스 마이그레이션은 미검증.
- [x] P6-05 로컬 및 독립 Primary S3 호환(Garage 2.4.1·보조 S3rver)에서 접근·잠금·저장·사본 생성·버전 bytes PASS. AWS/MinIO·다중 NC는 미검증.
- [x] P6-06 Chromium·Firefox × HTTPS 프록시 하위 경로 × HWP/HWPX × S3 2종 8개 조합 외부 요청·CSP·자산 오류·서비스워커 0, no-store/nosniff·동일 오리진 iframe 확인.
- [x] P6-07 README: 설치·빌드·설정·지원 포맷·제약·복구 방법·문제 해결 작성.
- [x] P6-08 릴리스 체크리스트, 잔여 결함·기술 부채 및 재현 로그 경로를 P6 보고서에 취합.

**산출물**: 설치 가능한 앱 패키지, 태그/체크섬, README, 테스트 리포트.  
**Exit Gate**: AGENT.md DoD 모두 충족; 지원 범위 내 치명적 데이터 손실·권한 우회 0건.

**2026-10-18 진행 결과: 부분 PASS / 운영 게이트 미완료.**
[P6 보고서](docs/P6-report.md), [릴리스 체크리스트](docs/P6-release-checklist.md),
[재현 스크립트](tools/run-p6.ps1). 자체 호스팅 자산·소스·고지·SBOM·SHA-256을 포함하는
`0.0.1-candidate` tar.gz를 만들었다. Primary S3 호환 경로에서 NC Node 잠금·실패 후
원본 복원·복구본 유지, versions bytes 조회와 HTTPS 프록시의 실제 편집·저장을 확인했다.
S3rver CopyObject 키 디코딩은 시험 도구에서 보정했으며 실제 Garage에는 보정 없이 검증했다. AWS/MinIO·Redis/다중 NC·
물리 장애·대용량 측정은 남아 있으며 정식 태그/서명은 발행하지 않았다. 배포 고지는 보수적 전체 목록 기준으로 보완했다.
최종 `run-p6.ps1 -SkipP1 -SkipRegression`이 끝까지 통과했고 결과를 보고서에 기록했다.

**2026-10-18 라이선스 변경**: 사용자 요청으로 앱 자체를 MIT로 전환했다.
LICENSE·Nextcloud/composer/npm 선언·앱 SBOM·Studio 앱 고지와 안내 문서를 맞췄다.
서드파티 고지는 원문과 라이선스를 유지하며 Docker 패키지 검증에서 선언 일치와 이전 앱 AGPL 고지 제거를 확인한다.

### P7 — 선택적 후속 기능 (MVP 외)

- [x] P7-01 기존 편집 셸을 재사용한 대형 모달·미리보기/편집, 미저장 종료 확인·저장 중 종료 거절·포커스 복원.
- [x] P7-02 기존 선택적 자동 저장에 더해 사용자·설치·파일·창별 로컬 초안 보관/복구/선택 삭제·7일 만료·파일별 최근 10개·서버 저장 후 정리.
- [x] P7-03 폴더 선택·확인한 덮어쓰기와 HWP/HWPX 형식 선택. 후속 요청으로 비활성 무늬 표현의 오탐을 보정해 공개 HWP 8개 변환 및 8개 브라우저 조합의 HWP→HWPX 저장·재열기·재저장 16건 통과. 실제 손실은 차단. [변환 보고서](docs/hwp-hwpx.md).
- [x] P7-04 고정 공식 NC 33/34 독립 볼륨과 실제 OCP 타입/PHPStan·저장 통합·두 브라우저 실행 매트릭스 통과. 공통 번들 사용, `info.xml` NC 33~35로 확장.
- [x] P7-05 공식 기본 액션으로 파일명 단일 클릭을 모달에 연결. native dialog 포커스 격리·종료 후 Files 행 포커스 복원·새 창 대안 유지.
- [x] P7-06 현재 편집 문서 첫 페이지 PNG 썸네일 다운로드(긴 변 최대 320px). Files 목록용 서버 공급자는 별도 범위. [출력 보고서](docs/P7-output-report.md).
- [x] P7-07 HTML 기반 Word 호환 DOC 다운로드 및 브라우저 ‘PDF로 저장’ 연결. 바이너리 DOC/DOCX·직접 PDF 직렬화는 제외.
- [x] P7-08 문서 전체 인쇄 미리보기·프린터 선택과 Ctrl+P/⌘P 연결. 실제 프린터 장치는 미검증.
- [x] P7-09 파일 메뉴의 설치 글꼴 감지·현재 창 TTF/OTF 불러오기·적용·삭제. 글꼴 파일은 서버 업로드/원본 HWP·HWPX 내 포함 없이 사용한다. NC35 루트/하위 경로 × 두 브라우저 × 두 형식 8조합 통과. 간헐 CSRF 거절·재시도 이력과 한계는 [글꼴 보고서](docs/P7-fonts-report.md).

**2026-10-18 P7-06~08 위 범위 구현·검증 완료.** NC 35 루트/하위 경로 × Chromium/Firefox ×
HWP/HWPX 8조합에서 다운로드·한글 출력·인쇄 호출·SVG 준비 후 미리보기 닫기·재출력·원본/dirty 보존 PASS.
단위 20개·양 경로 PHPStan·기존 저장 메뉴 회귀·인쇄 셸 인증/헤더 검사 PASS.
범위·재현·남은 제약은 [출력 보고서](docs/P7-output-report.md)를 따른다.

**2026-10-18 P7-01~05 구현·범위 검증 완료.** [P7 보고서](docs/P7-report.md),
[재현 스크립트](tools/run-p7.ps1), [독립 호환성 환경](compose.p7.yaml).
NC 35 루트/하위 경로·NC 33 루트·NC 34 하위 경로 × Chromium/Firefox 8개 조합에서
모달·미저장 종료·복구·형식 저장·원본 보존·CSRF/미인증/stale 거절·외부 요청 0을 확인했다.
복구 초안은 기본 꺼짐이며 브라우저 저장소다. 형식 변경에도 손실·구조 검사를 완화하지 않는다.
NC 33/34 S3 조합과 P6의 운영 잔여 게이트는 미검증이다. 정식 서명·태그는 발행하지 않았다.

## 4. 작업 분해·의존성

```mermaid
graph TD
  P0[P0: 환경·버전 고정] --> P1[P1: Studio 자체 호스팅]
  P0 --> P2[P2: NC Filesystem API]
  P1 --> P3[P3: RHWP↔NC 저장 통합]
  P2 --> P3
  P3 --> P4[P4: Files 앱 UX]
  P3 --> P5[P5: 저장 신뢰성]
  P4 --> P6[P6: 배포 및 회귀]
  P5 --> P6
  P6 --> P7[P7: 선택 기능·하위호환]
```

- **핵심 경로**: P0→P1/P2→P3→P5→P6.
- **병렬 가능**: P1(프런트 RHWP 자체 호스팅)과 P2(PHP Filesystem API)는 P0 후 병렬 진행할 수 있다.
- **가장 이른 중단 판단 지점**: P1에서 실제 자체 호스팅 WASM/CSP/iframe이 작동하지 않거나, P3에서 기존 SDK export가 필수 문서를 직렬화하지 못하면 설계를 재검토한다.

## 5. API/모듈 인터페이스: 구현 전 계약

### 서버 REST-like 내부 라우트 (앱 기준)

```text
GET /editor/{fileId}
GET /studio
GET /api/files/{fileId}/meta
GET /api/files/{fileId}/content
PUT /api/files/{fileId}/content
```

**GET meta 응답 예시** (계약 초안):

```json
{
  "fileId": 12345,
  "name": "report.hwpx",
  "format": "hwpx",
  "size": 153600,
  "etag": "opaque-revision-token",
  "canRead": true,
  "canUpdate": true
}
```

**PUT 규칙**:

```text
Content-Type: application/octet-stream
If-Match: "<GET에서 수신한 revision/ETag>"
Body: binary HWP or HWPX

성공: 200/204 + ETag(새 revision)
동시 수정: 412 Precondition Failed
조건 헤더 없음: 428 Precondition Required
잠금 실패: 423 Locked
```

서버는 fileId와 파일 포맷을 독립적으로 재검증한다. `If-Match` 비교 후 쓰기는 **파일 단위 직렬화된 임계 구역 안에서** 수행한다. 조건부 쓰기를 실질적으로 원자화할 방법이 없으면 저장 안전성 게이트를 통과하지 않은 것으로 처리한다.

### 브라우저 `RhwpAdapter` 인터페이스 초안

```ts
interface RhwpAdapter {
  mount(container: HTMLElement, studioUrl: string): Promise<void>
  open(content: ArrayBuffer, fileName: string): Promise<{ pageCount: number }>
  export(format: 'hwp' | 'hwpx'): Promise<Uint8Array>
  notifyPersisted(fileName: string): Promise<void>
  dispose(): void
}
```

- `studioUrl`은 Nextcloud에서 생성된 **동일 오리진** URL만 허용한다.
- 호스트 저장 UI는 서버가 반환한 파일 포맷/ETag와 함께 상태를 관리한다.
- `getDocumentState()`와 `onDocumentChanged()`는 범위 제한이 있으므로 **범용 dirty 이벤트로 오용하지 않는다**.

## 6. 수용 테스트 목록 (추적 가능 테스트 ID)

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| F-01 | 일반 HWP 열기·수정·저장·재열기 | 변경 내용 보존, 원본 형식 유지 |
| F-02 | 일반 HWPX 열기·수정·저장·재열기 | 변경 내용 보존, 원본 형식 유지 |
| F-03 | 읽기전용 공유 파일 열기/저장 | 열람 가능, 저장 불가/서버 거절 |
| F-04 | 남의 fileId 직접 접근 | 파일 바이트 미노출, 403/404 |
| F-05 | 로그인 세션 만료 중 저장 | 저장 실패, 원본 유지, draft 유지 |
| F-06 | 두 창이 동일 ETag로 저장 | 최초 성공 이후 stale PUT은 412, 덮어쓰기 없음 |
| F-07 | 다중 프로세스/노드 동시 저장 | 저장 직렬화 또는 결정적 충돌 검출 |
| F-08 | 네트워크 중단/스토리지 부족 | 원본 손상 없음, 사용자 안내, draft 유지 |
| F-09 | 서브디렉터리 설치(`/nextcloud`) | 모든 API·WASM·폰트·청크 경로 정상 |
| F-10 | Studio iframe/CSP/외부 리소스 | CSP 오류 없음, 외부 전송/폰트 요청 없음 |
| F-11 | 표·수식·그림·다중 섹션 문서 왕복 | 정의한 구조 지표와 외관 검사 통과, 손실은 차단 |
| F-12 | 암호 보호·손상 문서 | 안전한 거절/열람 전용, 무의도 원본 변형 없음 |
| F-13 | Primary S3 스토리지 | 읽기·저장·재열기 및 잠금/ETag 검사 통과 |
| F-14 | 파일 이동·삭제·공유 권한 회수 후 저장 | 권한과 현재 노드를 다시 검사하고 거부/안내 |
| F-15 | 저장 버튼 더블클릭·종료·새로고침 | 중복 저장 방지, 저장 상태 일치 |
| F-16 | 앱 설치·비활성화·재활성화 | 파일 원본 영향 없음, UI 정상 노출/제거 |
| F-17 | NC 사용자가 iframe에서 Ctrl+S | P5 완료 시 호스트 저장; 그 전엔 저장 완료로 오인하지 않음 |
| F-18 | 원본 내용 손실 가능성이 있는 파일 | 원본 덮어쓰기 차단 또는 별도 사본 저장 안내 |

**시험 증거**: 각 테스트에 환경(NC/RHWP/browser/storage), 재현 절차, 요청·응답 상태, 실제 결과, 로그/스크린샷, 재현 가능성, 판정(PASS/FAIL/BLOCKED)을 기록한다. 테스트 미실행은 PASS가 아니다.

## 7. 주요 위험·대응·결정 대기

| 위험 | 영향 | 대응 / 승인 기준 |
|---|---|---|
| RHWP가 복잡한 HWP(X)를 손실 직렬화 | **원본 문서 손상** | P5의 손실 보고 및 왕복 검증, 기본 원본 덮어쓰기 차단 |
| `If-Match` 검사와 쓰기 사이 경쟁 | 타인 편집 덮어쓰기 | P2 파일별 직렬화/분산 잠금 + 잠금 내 재검증 |
| 공개 SDK에 일반 dirty 이벤트 없음 | 자동저장 실패·닫기 경고 누락 | P5 자체 호스팅 dirty 구독과 실패 시 자동저장 중지 |
| 임베딩 모드 Ctrl+S는 저장 호출 아님 | 잘못된 저장 UX | P5 호스트 단축키 연결과 실제 저장 결과 표시 |
| Studio 기본 URL이 외부 출처 | 문서 유출 위험 | 외부 URL 금지, 동일 오리진 번들 강제 |
| Vite PWA scope 및 절대 URL | 자산 404·NC와 서비스워커 충돌 | P1 전용 엔트리/상대 경로/등록 제거 검증 |
| PHP와 브라우저의 대용량 버퍼링 | OOM/응답 중단 | 크기 제한, NC 스트림 검토, 대용량 스트레스 테스트 |
| 암호화 문서 export 의미 변화 | 암호·보안 속성 소실 | 지원 입증 전 수정/덮어쓰기 제한 |
| NC 33/34 하위호환 미입증 | 특정 환경 설치 실패 | NC 35 우선, 독립 검증 후 확대 |

**결정 대기**:
1. 앱의 최종 ID/배포명: nc-rhwp-editor
2. 최대 허용 문서 크기: 실제 WASM/브라우저 측정 후 지정; 수치를 임의로 확정하지 않음.
3. `Save As`, 모달, 자동저장의 MVP 포함 여부: `Save As` 및 자동저장 기능 적용.
4. RHWP 업스트림 브리지 확장: `Ctrl+S`, 범용 dirty 상태, content-loss report 중 실제 부족한 표면만 최소한으로 추가.
5. 지원 NC 최소 버전: **33**; P7 독립 Docker 실행·타입·브라우저 매트릭스 후 확대했다.

## 8. 구현 순서 체크포인트 및 보고 규칙

- 각 단계는 작업 PR/커밋과 테스트 증거를 연결한다.
- 변경 시 `AGENT.md`의 금지 조건을 먼저 확인한다.
- 시험환경 없이 코드 리뷰만 수행했다면 `검토 완료 / 실행 미검증`으로 기재한다.
- 매 단계 마무리에 아래 형식으로 보고한다.

```text
단계: P?-??
변경 파일:
개발/검증 근거:
실행 명령 및 결과:
테스트: PASS / FAIL / NOT RUN
보안·데이터 손실 검토:
남은 위험 / 차단 요소:
다음 작업:
```

### 개발 규칙 정비 (2026-10-17)

- [x] `AGENT.md`에 커밋 제목의 카테고리·범위 형식과 상세 본문 작성 규칙, 작성 예시를 추가했다.
- [x] `main`의 기존 커밋 3개에 카테고리와 상세 본문을 소급 적용하고, `docs/P1-report.md`의 기준 커밋 참조를 새 해시로 갱신했다.
- 검증 근거: `git diff --check` 통과 및 문서 diff 검토. 과거 커밋별 Git tree와 작성자·커미터 정보 및 일시가 동일함을 확인했다. Docker 실행 테스트는 문서·메시지만 변경하여 재실행하지 않았으며 실행 동작은 **미검증**이다.
- 이전 이력 보존: `refs/backup/commit-messages-20261017`에 재작성 전 `main`을 보존했다. 해시 대응표와 재작성·검사 스크립트는 Git 제외 경로인 `artifacts/commit-message-rewrite.json`, `artifacts/reword-commits.mjs`에 남긴다.
- 남은 위험: 메시지 형식의 자동 검증은 포함하지 않으므로 커밋 전 스테이징된 diff와 메시지를 대조한다.
- 다음 작업: 이후 커밋에 규칙을 적용하고, 앱 구현은 기존 P2 계획을 따른다.

## 9. 참조 문서

- RHWP 공식 저장소: <https://github.com/edwardkim/rhwp>
- RHWP 조사 기준 커밋: <https://github.com/edwardkim/rhwp/tree/1a76570e833917d15817415a53c09ad61ab3203f>
- `@rhwp/editor` API: <https://github.com/edwardkim/rhwp/blob/main/npm/editor/index.d.ts>
- `@rhwp/editor` 구현: <https://github.com/edwardkim/rhwp/blob/main/npm/editor/index.js>
- iframe RPC: <https://github.com/edwardkim/rhwp/blob/main/rhwp-studio/src/embed/rpc-router.ts>
- embed UI 모드: <https://github.com/edwardkim/rhwp/blob/main/rhwp-studio/src/ui/chrome-mode.ts>
- 출력 손실 보고: <https://github.com/edwardkim/rhwp/blob/main/rhwp-studio/src/core/export-content-loss.ts>
- NC Filesystem Node API: <https://docs.nextcloud.com/server/stable/developer_manual/basics/storage/filesystem.html>
- NC Controllers/CSRF: <https://docs.nextcloud.com/server/stable/developer_manual/basics/controllers.html>
- `@nextcloud/files` 호환성: <https://nextcloud-libraries.github.io/nextcloud-files/>
- NC transactional locks: <https://docs.nextcloud.com/server/stable/admin_manual/configuration_files/files_locking_transactional.html>

---

**현재 상태 선언**: P0~P5는 각 보고서에 명시한 로컬 Docker 환경과 정의한 공개 코퍼스에서 구현·검증했다. 승인된 자동저장·동일 형식 Save As·앱 ID 변경도 포함한다. 복잡한 실문서의 전체 무손실 보존과 운영 배포 준비 완료를 의미하지 않으며 P6 게이트가 남아 있다.

### 2026-10-18 — 편집기 내부 메뉴 통합 (P4 UX 보완)

- [x] 상단 저장·안내 패널 제거, RHWP 전체 창 표시.
- [x] 호스트 어댑터로 RHWP 파일 메뉴에 저장·사본·자동 저장·복구 링크 연결. 이름 입력·긴 안내는 대화상자, 상태는 하단 표시.
- [x] Docker 타입 검사·단위 13개·번들 빌드, 루트/하위 경로 Chromium·Firefox 메뉴/저장/권한/충돌 및 열기 실패 검증.
- 기존 통합 테스트의 UI 조회 경로를 공통 도우미로 보완했다. 전체 P3~P6 재실행은 미검증.
- 변경 근거·명령·검증 범위: [편집기 메뉴 보고서](docs/editor-menu.md).

- 2026-10-18 후속 사용자 요청: 추가했던 모달 3종 제거. 이름 입력·도움말은 파일 메뉴 내부 펼침, 오류는 하단 줄바꿈 표시. 모달 부재 검증 추가.

- 2026-10-18 저장 메뉴 누락 보완: JS·호스트 CSS·메뉴 CSS에 파일 내용 SHA-256 캐시 키 적용. E2E에 실제 파일과 URL 해시 일치 검사 추가.

### 2026-10-18 — 저장 위치 선택 및 확인된 덮어쓰기

- [x] 다른 이름으로 저장에서만 폴더 선택 모달 표시. 검색·상위/하위·내 파일·목록 페이지 지원.
- [x] 같은 이름은 모달 안에서 명시적 확인을 받은 뒤 대상 ID·ETag 조건으로 덮어쓰기. 변경·이동·교체 시 차단.
- [x] 서버 폴더 권한과 기존 생성/원본 저장 잠금·복구 경로 유지. Docker 정적·단위·서버 검증.
- 검증 명령·범위·근거: [저장 위치 선택 보고서](docs/save-browser.md).

- 2026-10-18 로딩 중 저장 모달 깜빡임 수정: Nextcloud CSS에서 닫힌 dialog가 표시되는 현상 재현. 비활성 template·hidden·닫힌 상태 CSS로 초기 노출 차단. 저장 메뉴에서만 열기 유지. 근거: docs/save-browser.md, tests/e2e/startup.mjs.

### 2026-10-19 — 검토 지적 수정

- [x] F1~F7 및 CanvasKit 로컬 글꼴 선택 수정, 실패 재현 회귀 추가.
- [x] 빌드·시험 시작/종료·결과·패키지의 해시/빌드 ID 연결, NC 33~35/P7 필수 CI 연결.
- [x] Docker 프런트 47개·릴리스 도구 6개·지원 버전 PHP/브라우저·CanvasKit 32조합·최종 후보 패키지 검증 PASS.
- 중첩 개체 저장은 보존 검증 범위 밖으로 차단한다. 기존 공통 이력과 미해결 복구본은 자동 삭제하지 않는다.
- 실제 검증 결과와 잔여 범위: [검토 수정 보고서](docs/review-fixes-2026-10-19.md).
