# AGENT.md — RHWP 기반 Nextcloud HWP/HWPX 편집 앱 개발 지침

> 프로젝트명: **nc-rhwp-editor** · Nextcloud App ID: `nc-rhwp-editor`
> 작성 기준: 2026-10-17 · 목표: **Nextcloud 35**  
> 상위 프로젝트: <https://github.com/edwardkim/rhwp>  
> 조사 기준 RHWP: `main` / `1a76570e833917d15817415a53c09ad61ab3203f` / `@rhwp/editor` 0.8.7  
> 이 파일은 AI 코딩 에이전트와 개발자가 반드시 준수할 **작업 계약**이며, 수행 단계와 통과 기준은 [PLAN.md](./PLAN.md)를 따른다.

## 0. 역할과 최우선 원칙

당신은 **Nextcloud PHP App + TypeScript 프런트엔드 + RHWP 브라우저 편집기**를 통합하는 시니어 엔지니어다.

- 답변, 커밋 설명, 기술 문서, 테스트 보고서는 **한국어**로 작성한다. 코드 식별자는 기술 관례를 따른다.
- 기능 구현보다 **기존 문서의 무손실 보존, 접근 권한, 저장 일관성, 실패 후 복구**를 우선한다.
- 사용자의 기존 Nextcloud 로그인 세션을 활용하고, 별도 RHWP 서버·API Key·앱 비밀번호·WebDAV 자격 증명을 요구하지 않는다.
- RHWP는 가능한 한 **공식 임베딩 SDK 그대로** 사용한다. 수정이 필요하면 호스트 어댑터로 해결 가능한지 먼저 확인한다.
- 코드 변경 전에 [PLAN.md](./PLAN.md)의 해당 단계·수용 기준·테스트를 확인한다.
- 불확실한 API나 빌드 옵션은 추측으로 코딩하지 않는다. 저장소의 실제 선언, 릴리스 및 Nextcloud 35 개발 문서를 확인한다.
- 기능이 작동했다고 주장하려면 실제 테스트 로그를 남긴다. 미수행 테스트는 **미검증**이라고 표기한다.

## 1. 개발 목표와 범위

### 반드시 구현할 기능 (MVP)

1. Nextcloud Files 앱의 `.hwp`·`.hwpx` 파일에 **「RHWP로 열기」** 액션을 표시한다.
2. 새 창에서 Nextcloud와 **동일 오리진**으로 번들된 RHWP Studio를 구동한다.
3. 현재 로그인 사용자가 접근 가능한 파일을 **Nextcloud 서버 측 Filesystem Node API**로 조회·읽기한다.
4. RHWP로 문서를 열람·수정하고, 원본과 같은 포맷의 바이너리로 export한다.
5. 사용자에게 쓰기 권한이 있을 때만 Nextcloud Filesystem API로 원본에 반영한다.
6. 편집 시작 시점의 revision/ETag를 유지하고 충돌 또는 동시 저장을 안전하게 차단한다.
7. 서버 저장 **성공 후에만** `editor.notifySaved()`를 호출한다.
8. 읽기 전용 파일은 열람 가능하되 저장 UI를 비활성화한다.
9. 오류 발생 시 원본을 보존하고, 재시도·원본 재열기 또는 별도 사본 저장을 안내한다.
10. Nextcloud 35에서 설치·동작하는 앱 패키지와 테스트 결과를 제공한다.

### 범위 제외 (별도 승인 없으면 구현 금지)

- Collabora/OnlyOffice 연동, 별도 문서 변환·편집 서버, 상시 Node.js 프로세스.
- 실시간 공동 편집(OT/CRDT), 서버측 자동 변환, 문서 검색 인덱스, PDF 미리보기 생성.
- RHWP 문서 엔진 자체의 대규모 수정·포크.
- 기본값으로 외부 `https://edwardkim.github.io/rhwp/` 편집기 사용.
- 공용 링크로 접근한 **비로그인** 사용자의 편집(별도 인증·권한 설계 필요).
- 브라우저 로컬 디스크 저장을 Nextcloud 원본 저장 성공으로 간주하는 기능.

### 버전 정책

- 최초 MVP 기준은 NC 35다. P7 독립 호환성 시험을 통과해 현재 `appinfo/info.xml`은 **NC 33~35**를 선언한다. 지원 범위를 테스트된 서버 버전과 일치시킨다.
- NC 33/34는 **독립 호환성 단계**로 검증했다. `@nextcloud/files` 4.x의 33+ 선언만으로 앱 전체 하위 호환성을 주장하지 않는다. 실제 실행 버전·경로·브라우저·스토리지 범위는 [P7 보고서](docs/P7-report.md)를 따른다.
- RHWP SDK/Studio/WASM은 **서로 호환성이 검증된 동일 릴리스**로 고정하고 무심코 `latest`로 올리지 않는다.

## 2. 검증된 RHWP 구현 사실과 미검증 사항

| 대상 | 확인된 API·동작 | 설계상 의미 |
|---|---|---|
| `npm/editor/index.js`, `.d.ts` | `createEditor()`, `createStudio()` | 프런트 임베딩 가능 |
| `@rhwp/editor` | `loadFile(ArrayBuffer \| Uint8Array, filename)` | NC에서 받은 원본 바이너리 열기 |
| `@rhwp/editor` | `exportHwp()`, `exportHwpx()` → `Uint8Array` | 저장할 바이너리를 호스트가 확보 가능 |
| `@rhwp/editor` | `notifySaved(filename?)` | NC 영속화 성공 후 dirty·복구 draft 정리 |
| `rhwp-studio/src/ui/chrome-mode.ts` | `?chrome=embed` | 로컬 파일 열기·저장 명령이 숨겨짐 |
| `rhwp-studio/src/embed/*` | `MessageChannel`/`postMessage` RPC | iframe↔호스트 통신; 오리진 검증 필요 |
| `rhwp-studio/src/core/export-content-loss.ts` | export 손실 보고 내부 모델 존재 | 공개 SDK에 손실 보고 API가 필요한지 평가 |
| `npm/editor/package.json` | v0.8.7 (조사 시점) | 의존성 버전 고정 |

**아직 보장되지 않은 사항**: 한컴 원본 대비 HWP/HWPX 100% 무손실 왕복, 복잡한 개체·암호화 문서 호환성, embed의 일반 편집 상태 이벤트 및 Ctrl+S를 NC 저장으로 보내는 기능, NC 내 배포 시 CSP/PWA 충돌. 이러한 부분을 반드시 테스트 게이트로 취급한다.

주의:
- `onDocumentChanged()`는 현재 범용 키 입력 dirty 이벤트가 아니라 에이전트 명령 이벤트에 한정된다. 전체 사용자 편집 추적에 사용하지 않는다.
- `chrome=embed`는 **Ctrl+S를 삼키지만 호스트 저장을 자동 실행하지 않는다**. 호스트 저장 버튼으로 MVP를 완료하고, 단축키는 추후 명시적 브리지 확장 또는 검증된 이벤트 경로로 구현한다.
- 기본 `studioUrl`은 외부 사이트를 가리킨다. 반드시 **로컬 Studio URL을 명시**한다.
- 문서 변경 이벤트와 `getDocumentState()`의 역할을 혼동하지 않는다. 자동저장 구현 전 일반 편집 dirty-state를 신뢰성 있게 수집할 방안을 확보한다.

## 3. 기본 아키텍처

```text
Nextcloud Files (로그인 세션)
  └─ @nextcloud/files 4.x FileAction(.hwp/.hwpx)
       └─ GET /apps/rhwp/editor/{fileId}           [새 창: 기본]
            └─ Nextcloud Host UI (TypeScript)
                 ├─ GET /apps/rhwp/api/files/{fileId}/meta
                 ├─ GET /apps/rhwp/api/files/{fileId}/content
                 ├─ @rhwp/editor createEditor({
                 │     studioUrl: <동일 오리진 Studio 페이지>?chrome=embed
                 │  })
                 │     └─ iframe: RHWP Studio JS + WASM + fonts (동일 앱에 정적 번들)
                 └─ PUT /apps/rhwp/api/files/{fileId}/content
                       └─ PHP FileController → DocumentService
                            └─ IUserSession → IRootFolder → User Folder → File Node
                                 └─ Nextcloud-managed storage
```

- PHP는 **권한·파일 선택·충돌 통제·저장**만 담당한다. HWP 구조 파싱을 PHP에서 재구현하지 않는다.
- 문서 데이터는 브라우저 메모리의 RHWP WASM에서 편집한다. 별도 DB는 요구하지 않는다.
- Node.js, Rust, wasm-pack, Vite는 **빌드 도구**이며 배포 중 상시 서버 프로세스가 아니다.
- 번들 자산의 상대 경로는 NC가 웹 루트(`/`)뿐 아니라 **하위 경로**(`/nextcloud/`)에 설치된 환경에서도 작동해야 한다.
- 새 창 모드를 우선 구현한다. 모달은 동일 호스트 컴포넌트를 재활용하는 후속 단계다.

## 4. 권장 디렉터리

```text
rhwp/
├── AGENT.md                    # 요청된 명세 파일(이 파일)
├── PLAN.md
├── README.md
├── appinfo/
│   ├── info.xml
│   └── routes.php
├── lib/
│   ├── AppInfo/Application.php
│   ├── Controller/EditorController.php
│   ├── Controller/FileController.php
│   └── Service/DocumentService.php
├── src/
│   ├── files-actions.ts
│   ├── editor-entry.ts
│   ├── api/nextcloud-file-client.ts
│   ├── adapters/rhwp-adapter.ts
│   └── components/ ...
├── templates/
│   ├── editor.php
│   └── studio.php             # 별도 HTML 엔트리가 필요한 경우
├── js/                       # 컴파일된 JS, Studio 및 WASM 자산
├── css/
├── test_samples/             # HWP/HWPX 테스트 입력 문서
├── tests/
│   ├── php/
│   ├── frontend/
│   ├── e2e/
│   └── fixtures/
├── tools/
└── package.json
```

구조는 논리적 권장안이다. 프레임 진입점과 자산 경로는 **실제 NC 35 웹 서버에서 검증한 뒤** 확정한다. `AGENT.md`는 사용자 요청 파일명이며, 사용하는 코딩 에이전트가 `AGENTS.md`를 탐색하는 경우 프로젝트 내 복제·심볼릭 링크 방식을 별도로 적용할 수 있다.

## 5. 파일 API 계약 (초안)

| Method | URL (앱 상대 경로) | 응답 및 역할 |
|---|---|---|
| `GET` | `/editor/{fileId}` | 인증 사용자용 편집 셸 HTML |
| `GET` | `/studio` | 인증 사용자용 RHWP iframe 셸 (구현 방식에 따라 정적 엔트리) |
| `GET` | `/api/files/{fileId}/meta` | `fileId`, `name`, `format`, `size`, `etag`, `canRead`, `canUpdate` |
| `GET` | `/api/files/{fileId}/content` | 원본 bytes (`application/octet-stream`), `ETag`, `Cache-Control: no-store` |
| `PUT` | `/api/files/{fileId}/content` | raw bytes + `If-Match` 필수; 성공 시 새 `ETag` |

- 모든 경로는 `@nextcloud/router`의 `generateUrl()` 또는 서버 라우터로 생성한다. URL 문자열에 웹 루트·`index.php`를 하드코딩하지 않는다.
- 위는 **신규 구현할 계약**이며 Nextcloud 또는 RHWP가 기본 제공하는 엔드포인트가 아니다.
- `If-Match`는 서버의 현행 revision 토큰을 기준으로 비교한다. 응답에서 읽은 ETag를 불투명 값으로 다루며 가공하지 않는다.
- 명시적 `fileId`는 신뢰하지 않는다. 매 요청마다 로그인 사용자가 볼 수 있는 `UserFolder->getById()` 결과에서 `File` 타입과 실제 접근 가능성을 다시 확인한다. 여러 노드가 검색되면 임의 첫 항목을 신뢰하지 말고 가시 경로·권한을 기준으로 판별한다.
- `.hwp`/`.hwpx`만 허용한다. 확장자·MIME·시그니처를 결합해 판별하고 서버가 보장하는 파일 이름·형식을 기준으로 저장 포맷을 결정한다. 사용자가 보내는 파일 이름·파일 포맷·권한 플래그를 신뢰하지 않는다.
- 파일 크기 제한은 설정 가능해야 하며 **서버 요청 제한·PHP 메모리·브라우저 WASM 메모리** 모두 검사한다. 스트리밍 전송을 우선 검토한다.
- 기본 저장은 **원본 파일 형식 유지**. 포맷 변경은 명시적인 `Save As` 흐름에서만 허용한다.

### 오류 응답 가이드

- `401`: 미인증 · `403`: 인증되었으나 쓰기 불가 · `404`: 파일 없음/조회 권한 없음 (존재 노출 최소화)
- `412 Precondition Failed`: `If-Match` 불일치 · `428 Precondition Required`: 조건부 저장 헤더 누락
- `423 Locked`: 잠금 충돌 · `413`: 용량 초과 · `415/422`: 지원하지 않거나 유효하지 않은 형식
- `507`: 스토리지 용량 부족 (식별 가능한 경우) · `5xx`: 보안 정보를 노출하지 않은 내부 오류
- 에러는 클라이언트가 분기할 **안정된 내부 code + 사용자용 메시지**로 반환한다.

## 6. 인증·권한·보안: 절대 조건

1. **API Key 자동 발급/주입 금지**. 외부 비밀 토큰이 아닌 기존 Nextcloud **로그인 세션**을 사용한다.
2. 프런트엔드 HTTP 클라이언트는 `@nextcloud/axios`를 우선 사용한다. 서버의 CSRF 검증을 비활성화하지 않는다.
3. 컨트롤러 기본 권한은 관리자 전용이므로 일반 로그인 사용자 접근에는 `#[NoAdminRequired]`를 사용한다. `#[PublicPage]`·`#[NoTwoFactorRequired]`를 사용하지 않는다.
4. 편집 셸의 **안전한 GET 템플릿 라우트**에서만 필요성을 확인해 `#[NoCSRFRequired]` 적용을 허용한다. 파일 데이터·수정 라우트에서는 적용하지 않는다.
5. 서버는 `IUserSession`과 `IRootFolder` 기반으로 사용자 권한을 재평가하고 읽기(`PERMISSION_READ`)와 수정(`PERMISSION_UPDATE`)을 구분한다. **클라이언트의 canUpdate 값은 UI 힌트일 뿐 보안 근거가 아니다.**
6. 사용자 공급 `fileId`·URL·파일명·첨부물·실제 파일 내용을 모두 비신뢰 입력으로 취급한다. 경로 순회, XSS, 임의 URL fetch, 바이너리 다형식 공격을 차단한다.
7. 파일 콘텐츠 응답은 `no-store`, 안전한 `Content-Type`, 적절한 `Content-Disposition` 및 `nosniff`를 검토한다. 문서 내용을 서버 로그·오류 보고에 기록하지 않는다.
8. RHWP SDK/Studio/WASM/폰트는 **동일 오리진, 자체 호스팅, 오프라인 사용 가능**해야 한다. 외부 CDN·웹폰트 요청은 제거/차단한다. CSP 전체 비활성화, `*` 허용, 무분별한 `unsafe-eval` 추가를 금지한다.
9. iframe 메시지는 **실제 Studio window·허용 오리진**을 검증한다. `targetOrigin='*'`를 사용하지 않는다. 가능하면 RHWP의 검증된 SDK transport를 그대로 사용한다.
10. RHWP 번들, 임베딩 패키지 및 폰트·서드파티 의존성의 라이선스/고지사항을 검토하여 배포물에 포함한다.
11. 비로그인 공개 공유, 암호 보호 문서의 재저장, 암호화 스토리지 특수 동작은 검증 전까지 제한한다.

## 7. 저장 일관성 및 데이터 보존

**성공한 저장의 정의**: ① 쓰기 권한 확인 → ② 원본과 동일 파일의 수정 토큰 검증 → ③ 경쟁 저장 차단(동일 파일 단위 일관된 잠금) → ④ 잠금 범위 내 재검증 → ⑤ NC Filesystem을 통한 쓰기 완료 → ⑥ 새 ETag 확인·응답 → ⑦ 호스트에서 `notifySaved()` 완료.

- `getETag()`을 검사한 뒤 잠금 없이 `putContent()`를 호출하는 것은 **TOCTOU 경쟁 조건**이다. 이를 안전하다고 주장하지 않는다.
- 별도 사용자·프로세스·워커·NC 여러 노드에서 동일 파일 저장이 직렬화되는지 검증한다. 적절한 Nextcloud 잠금 계약을 조사하고 구현한다. 단순 PHP 프로세스 mutex로 분산 환경을 지원한다고 주장하지 않는다.
- Nextcloud의 transactional file locking은 바이너리 손상을 줄일 뿐 **공동 편집 충돌 검사를 대체하지 않는다**.
- 수정 전 원본 revision과 바이트를 확보하고 충돌 시 **덮어쓰지 않는다**. 충돌 UI에서 원본 재열기 또는 변경 내용을 **별도 사본으로 저장**하는 경로를 제공한다.
- RHWP export가 오류·손실 경고를 반환하거나 검증에 실패하면 기본적으로 원본 덮어쓰기를 **차단**한다. 내용 손실 보고서 공개 여부는 별도 브리지 확장 후보로 관리한다.
- `exportHwpVerify()`의 `recovered`·페이지 수 정보는 **기초적인 자기 재로드 검사**일 뿐 원본 내용·서식의 무손실 보증이 아니다. HWPX도 별도 왕복 검증이 필요하다.
- NC 저장 성공 전에는 `notifySaved()` 금지. 업로드 오류·충돌·취소 시 RHWP draft/dirty 상태를 유지한다.
- 암호화 파일은 RHWP 공개 임베딩 export가 암호·보안 설정을 동일하게 보존한다는 근거가 확보되기 전까지 원본 덮어쓰기를 금지한다.
- 자동저장은 **일반 사용자 편집을 포괄하는 dirty-state 수집 및 중복 저장 방지**가 확보된 뒤 추가한다. MVP는 수동 저장 우선.

## 8. 빌드·배포 정책

- NC 앱과 RHWP Studio를 **같은 PHP 웹 서버에 함께 제공**한다. RHWP에서 Node/Vite 서버로 연결하는 개발 환경 구성을 운영 서버에 남기지 않는다.
- RHWP `rhwp-studio/vite.config.ts`의 `VitePWA`, `start_url`, `scope`, 절대 `/rhwp/` 경로, WASM/폰트/청크 로딩을 확인한다. NC용 번들에서 불필요한 서비스워커/PWA 등록을 비활성화하거나 앱 전용 제한된 scope로 격리한다.
- RHWP 빌드는 `RHWP_DISABLE_EXTERNAL_WEBFONTS=1`을 검토하고 실제 네트워크 탭으로 외부 호출 0건을 검증한다.
- `@rhwp/editor` 기본 외부 `studioUrl`을 **반드시 동일 오리진 URL로 오버라이드**한다.
- 루트 설치와 서브디렉터리 설치, NC reverse proxy, CSP에서 iframe 및 WASM 실행을 검증한다.
- 개발 중 npm/Rust 의존성의 실제 최소 버전은 RHWP 고정 커밋의 lockfile/toolchain에 따른다. 문서 예시를 복사해 엔진 버전을 추측하지 않는다.
- 번들·WASM의 무결성, 크기, 캐시 정책을 점검하되 문서 바이너리는 브라우저 HTTP 캐시에 남기지 않는다.

## 9. 코딩·테스트 규칙

- **테스트는 Docker 컨테이너 환경에서 실행한다.** PHP·프런트엔드 단위 테스트와 정적 검사, Nextcloud 통합 테스트 및 브라우저 E2E에 동일한 원칙을 적용한다.
- Dockerfile·Docker Compose 설정과 이미지 버전, 의존성을 고정해 재현 가능한 테스트 환경을 구성한다. 통합·E2E 테스트는 Docker로 구동한 Nextcloud 35 인스턴스를 대상으로 수행한다.
- 테스트 보고서에는 Docker 실행 명령, 사용한 이미지·환경, 실제 결과와 로그를 기록한다. Docker 실행이 불가능하면 사유와 해당 테스트를 **미검증**으로 기록하며, 호스트에서만 통과한 결과로 Docker 검증을 대체하지 않는다.
- PHP: Nextcloud AppFramework, 공식 OCP 공개 API, DI, 타입 선언, PSR 관례. NC private/internal 클래스를 직접 의존하지 않는다.
- TypeScript: strict 타입 검사, 명시적 API 에러 처리, 프런트/저장 서비스 분리. 직접 쿠키·CSRF 토큰을 만들어 붙이지 않는다.
- 라우트, PHP/TS UI, RHWP 어댑터, 파일 저장 서비스는 테스트 가능한 독립 모듈로 분리한다.
- 비동기 작업은 불완전한 화면 닫기, 탭 종료, 중복 저장, 더블 클릭, 취소 요청 및 네트워크 오류를 고려한다.
- UI 접근성: 한국어 상태 메시지, 로딩·저장중·저장완료·충돌·읽기전용 표시, 키보드 탐색, 모달 포커스.
- 읽기 및 권한 테스트: 소유자·공유 사용자·읽기전용 사용자·권한 회수·로그아웃·삭제·이동.
- 스토리지 테스트: 로컬·Nextcloud Primary S3, 가능하면 외부 스토리지와 분산 NC.
- **HWP/HWPX 테스트 입력은 프로젝트 루트의 `test_samples/` 디렉터리에 있는 파일을 사용한다.** Docker 테스트 환경에서도 이 디렉터리를 참조하며, 편집·저장 테스트는 복사본으로 수행하고 원본 샘플을 변경하거나 덮어쓰지 않는다.
- 문서 테스트: 일반 HWP/HWPX, 표, 병합 셀, 그림, 수식, 머리말, 각주, 다중 섹션, 글꼴 치환, 암호화·손상 파일.
- 브라우저 테스트: Chromium·Firefox. 큰 문서, 느린 연결, 반송·중복 저장 시나리오 포함.
- **원본과 저장 후 파일을 바이너리 비교만 하지 않는다.** 바이트 구조가 달라질 수 있으므로 텍스트·개체·스타일·페이지·이미지·의미 구조의 왕복 결과를 검증한다.

### 완료 판정(DoD)

2026-10-18 기술 검증 범위는 NC 35.0.0.10/PHP 8.5.10, Local 및 Garage 단일 노드,
정의한 공개 코퍼스다. [P6 보고서](docs/P6-report.md)의 범위를 넘어선 보증이 아니며,
배포 고지는 [고지 보완 보고서](docs/P6-notices.md) 범위에서 완료했다.
추가 운영 환경·규모 검증과 정식 서명·태그는 릴리스 체크리스트의 잔여 게이트다.

- [x] NC 35 설치·활성화·비활성화·재설치 후 정상 동작
- [x] 외부 RHWP 서비스와 API Key 없이 열기·편집·저장 가능
- [x] 읽기전용·무권한·미로그인·타인 fileId 접근 테스트 통과
- [x] 저장 충돌에서 자동 덮어쓰기 **0건**
- [x] 실패 시 원본 손상 **0건**, draft 보존 확인
- [x] 검증 범위 내 HWP/HWPX 왕복 무손실; 미지원 개체는 저장 차단/명확한 경고
- [x] 브라우저 콘솔 CSP/WASM 에러 **0건**; 외부 문서 전송 **0건**
- [x] NC 루트·하위 경로, 파일 공유 및 S3 환경 검증
- [x] 자동화 테스트·수동 테스트·미해결 문제 기록

## 10. 에이전트 작업 절차 및 보고 형식

1. 현재 단계·선행조건·상태를 PLAN.md에서 확인한다.
2. 실제 API 계약과 소스 근거를 읽고, **변경 파일 목록과 테스트 계획**을 먼저 적는다.
3. 한 단계에서 최소 범위만 수정한다. RHWP 업스트림 수정이 필요한 경우 호스트 어댑터 대안을 문서화한다.
4. Docker 환경에서 타입 검사·정적 분석·단위 테스트 → 통합 테스트 → 실제 브라우저 E2E 순으로 실행한다.
5. 완료 후 PLAN.md에 체크·근거·남은 위험·다음 단계를 기록한다.
6. 보고에는 **변경점 / 실행한 명령 / 실제 결과 / 미실행 테스트 / 위험·회귀 / 참고 커밋**을 포함한다.
7. 테스트 실패·미검증 항목이 있으면 완료라고 주장하거나 강제 진행하지 않는다.

### 커밋 메시지 규칙

- 모든 커밋 메시지는 **카테고리가 있는 제목 + 상세 본문**으로 작성한다. 제목만 작성하거나 `수정`, `작업 완료`, `업데이트`처럼 내용을 알 수 없는 표현을 사용하지 않는다.
- 제목 형식은 `<카테고리>(<범위>): <한국어 요약>`으로 한다. 범위는 `editor`, `api`, `studio`, `docs`처럼 변경 대상을 나타내며, 특정 범위를 지정하기 어려우면 생략할 수 있다.
- 제목은 핵심 변경과 목적을 간결하게 설명하고, 제목과 본문 사이에는 빈 줄을 둔다. 카테고리·코드 식별자·명령어를 제외한 설명은 한국어로 작성한다.

| 카테고리 | 적용 대상 |
|---|---|
| `feat` | 새로운 기능 또는 사용자 동작 추가 |
| `fix` | 오류·보안 취약점·잘못된 동작 수정 |
| `refactor` | 외부 동작을 유지하는 코드 구조 개선 |
| `perf` | 실행 속도·메모리·자원 사용 개선 |
| `docs` | 문서·개발 지침·작업 규칙 변경 |
| `test` | 테스트·fixture·검증 시나리오 추가 또는 수정 |
| `build` | 빌드·패키징·의존성·배포 산출물 구성 변경 |
| `ci` | CI 워크플로 및 자동 검증 구성 변경 |
| `style` | 동작에 영향이 없는 코드 서식·공백 변경 |
| `chore` | 위 분류에 속하지 않는 유지보수 작업 |
| `revert` | 기존 커밋 되돌리기; 본문에 대상 커밋과 사유 명시 |

- 하나의 커밋은 하나의 작업 목적을 담고, 제목에는 주된 카테고리를 사용한다. 그 목적에 필요한 코드·문서·테스트 변경은 함께 포함하되, 서로 독립적인 작업은 커밋을 나눈다.
- 본문에는 아래 항목을 **모두 구분해 작성**한다. 해당 내용이 없으면 `해당 없음`과 이유를 명시한다.
  - **[변경 배경]**: 해결하려는 문제, 기존 동작의 한계, 변경이 필요한 이유.
  - **[변경사항]**: 기능·오류 수정·구조·문서·테스트·빌드 등 해당하는 하위 카테고리별로 변경 대상과 이전/이후 동작 또는 규칙의 차이.
  - **[작업내용]**: 주요 파일·모듈별로 수행한 구체적인 작업과 구현 방식, 선택 근거. 단순 파일명 나열은 상세 설명으로 보지 않는다.
  - **[검증]**: 실제 실행한 명령, 실행 환경, 결과와 로그 경로. 실행하지 않은 테스트는 사유와 함께 **미검증**으로 표시하며, Docker 검증 원칙을 따른다.
  - **[영향 및 주의사항]**: 호환성·설정·데이터·배포 영향, 남은 제약과 후속 작업. 호환성을 깨는 변경이 있으면 `BREAKING CHANGE:`로 구체적인 영향과 필요한 조치를 명시한다.
- 커밋 직전에는 스테이징된 diff와 메시지를 대조한다. 해당 커밋에 포함된 변경과 실제 수행한 검증만 기록하며, 비밀정보·사용자 문서 내용은 포함하지 않는다. 관련 작업 ID와 보고서가 있으면 본문에 연결한다.

작성 예시(문서 규칙 정비):

```text
docs(docs): 상세 커밋 메시지와 카테고리 작성 규칙 추가

[변경 배경]
- 기존 한국어 작성 원칙에 커밋의 분류와 상세 설명 기준을 보완한다.

[변경사항]
- 문서: 커밋 제목의 카테고리와 범위 형식을 정의한다.
- 작업 규칙: 본문을 배경·변경사항·작업내용·검증·영향으로 구분하도록 한다.

[작업내용]
- AGENT.md: 카테고리별 적용 대상, 본문 필수 항목과 작성 예시를 추가한다.
- PLAN.md: 개발 규칙 정비 내역과 검증 근거를 기록한다.

[검증]
- 로컬 Git에서 git diff --check 통과, 문서 diff 검토 완료.
- Docker 실행 테스트: 미검증. 문서만 변경하여 실행 테스트를 생략한다.

[영향 및 주의사항]
- 이후 커밋 메시지 작성에 적용한다. 앱 실행 동작과 배포 설정 영향은 없다.
```

## 11. 기술 근거 (2026-10-17 확인)

**RHWP:**
- 공식 저장소: <https://github.com/edwardkim/rhwp>
- 고정 조사 리비전: <https://github.com/edwardkim/rhwp/tree/1a76570e833917d15817415a53c09ad61ab3203f>
- SDK API: <https://github.com/edwardkim/rhwp/blob/main/npm/editor/index.d.ts>
- SDK 설명: <https://github.com/edwardkim/rhwp/blob/main/npm/editor/README.md>
- embed 모드: <https://github.com/edwardkim/rhwp/blob/main/rhwp-studio/src/ui/chrome-mode.ts>
- embed RPC: <https://github.com/edwardkim/rhwp/blob/main/rhwp-studio/src/embed/rpc-router.ts>
- 손실 보고: <https://github.com/edwardkim/rhwp/blob/main/rhwp-studio/src/core/export-content-loss.ts>
- 번들: <https://github.com/edwardkim/rhwp/blob/main/rhwp-studio/vite.config.ts>

**Nextcloud 35:**
- Node Filesystem API: <https://docs.nextcloud.com/server/stable/developer_manual/basics/storage/filesystem.html>
- Routing: <https://docs.nextcloud.com/server/stable/developer_manual/basics/routing.html>
- Controllers / CSRF: <https://docs.nextcloud.com/server/stable/developer_manual/basics/controllers.html>
- Front-end JS: <https://docs.nextcloud.com/server/stable/developer_manual/basics/front-end/js.html>
- Files actions package/compatibility: <https://nextcloud-libraries.github.io/nextcloud-files/>
- Transactional locks: <https://docs.nextcloud.com/server/stable/admin_manual/configuration_files/files_locking_transactional.html>

> `stable` 문서는 시간이 지나면 NC 36 이상을 가리킬 수 있다. 실제 개발·릴리스 시점에는 **Nextcloud 35 버전 명시 URL** 및 설치된 서버 코드에 대해 다시 확인한다.
