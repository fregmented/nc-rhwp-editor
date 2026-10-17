# P4 — Files 액션 및 화면 UX

단계: P4-01~06. P4-07 선택 모달은 새 창 우선 정책에 따라 제외한다.

## 변경 내용과 근거

- `src/files-actions.ts`, `tools/vite-files.mjs`: 고정 `@nextcloud/files` 4.0.0의
  `IFileAction`·`ActionContextSingle.nodes: [INode]`·`Promise<boolean | null>`에 맞춘
  `RHWP로 열기` 액션과 IIFE 초기화 번들. 단일 파일·읽기 권한·확장자·안전한 정수 ID를
  검사하고 `generateUrl()`로 새 창을 연다. 기본 열기 동작은 등록하지 않는다.
- `Application.php`, `LoadFilesScripts.php`: NC 35의 `LoadAdditionalScriptsEvent`에
  리스너를 등록하고 `Util::addInitScript()`로 액션을 Files 렌더링 시 로드한다.
- `src/files-sync.ts`: 웹루트별 동일 오리진 BroadcastChannel에 저장한 파일 ID만 전달한다.
  Files는 알림을 신뢰한 값으로 행을 수정하지 않고, 현재 세션의 DAV stat을 다시 수행해
  ID를 비교하고 `files:node:updated`를 발행한다. 포커스 복귀 시 재조회도 제공한다.
  원본 저장 성공 후 알리므로 편집기 notifySaved 실패와 목록 갱신을 분리한다.
- `editor-entry.ts`, `templates/editor.php`, `css/editor.css`: 편집/열람 전용 표시,
  새 창 Files·로그인 링크, 오류 alert·포커스, 명시적 Esc/새로고침 안내와 좁은 화면 스타일.
- `tools/run-p4.ps1`, `tests/e2e/p4*.mjs`, CI: Docker 빌드·설치·공개 fixture 사본 준비와
  Chromium/Firefox × 루트/하위 경로 검증, 결과 JSON·스크린샷 기록.
- `package.json`·lock: 이미 설치된 전이 의존성 `@nextcloud/event-bus` 3.3.3을 직접 의존성으로 고정.

API 근거는 설치된 npm 배포 선언과 NC `35.0.0.10` 서버의 실제 Files 이벤트/리스너,
[NC 35 JS 로더 문서](https://docs.nextcloud.com/server/stable/developer_manual/basics/front-end/js.html),
[NC 35 Files 이벤트 문서](https://docs.nextcloud.com/server/stable/developer_manual/client_apis/files.html)다.
핵심 타입 경로는 `node_modules/@nextcloud/files/dist/actions/fileAction.d.ts`,
`dist/types.d.ts`, `dist/dav/dav.d.ts`다. 문서의 stable 링크는 추후 버전을 가리킬 수 있다.

## 실행 환경과 재현

NC `35.0.0.10` / PHP `8.5.10`, RHWP `0.8.7` 고정 커밋,
빌드 Node `24.14.0`, Playwright `1.58.2` Chromium/Firefox(시험 실행 Node `24.13.0`),
SQLite·로컬 스토리지·Docker 내부 HTTPS다. 이미지 digest는 기존 compose 파일을 따른다.

```powershell
./tools/run-p4.ps1 -SkipP1
# 기존 저장·실패·종료 처리의 회귀 검사
./tools/run-p3.ps1 -SkipP1
# 최종 오류 문구 보강 후, P3가 설치한 편집기에서 추가 확인
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/p4-errors.mjs
git diff --check
```

새 환경에서는 `-SkipP1`을 생략한다. 시험 사본만 갱신하며 원본 샘플은 읽기 전용 마운트다.

## 실행 결과

| 검사 | 결과 | 증거 |
|---|---|---|
| strict TS·SDK 계약·편집기/Files 번들 | PASS | `artifacts/p4-build.log`, 최종 편집기 `artifacts/p3-build.log` |
| 루트/하위 경로 PHP 문법·앱 설치 | PASS | `artifacts/p4-*-install.log`, 최종 편집기 `artifacts/p3-*-install.log` |
| Chromium/Firefox × 루트/하위 경로 × HWP/HWPX Files 열기·실제 편집·원본 저장·목록 갱신 | PASS (8개 조합) | `artifacts/p4-e2e.log`, `artifacts/p4/results.json` |
| 읽기 공유·편집 공유, 미지원 확장자·폴더·다중 선택·읽기 불가·안전 정수 밖 ID, 오류 alert·포커스 | PASS (4개 브라우저/경로 묶음) | 동일 로그/JSON |
| Esc·새로고침 취소·실제 창 닫기 경고 취소, noopener, 목록 포커스 재조회 | PASS | 동일 로그/JSON |
| 최종 손상 문서·초기 500 오류 안내·버튼 비활성·alert 포커스 | PASS (4개 묶음) | `artifacts/p4-errors.log`, `artifacts/p4/errors.json` |
| P3 전체 저장·실패 복구 회귀, 서버 revision | PASS (16개 기록) | `artifacts/p3-e2e.log`, `artifacts/p3/results.json`, `artifacts/p3-*-revision.log` |
| Git 공백 검사 | PASS | `git diff --check` |

P4 본 시험 JSON은 포맷별 8개와 권한/오류/네트워크 묶음 4개, 총 12개 기록이다.
**최종 판정: PASS.** 필수 P4-01~06 게이트를 충족했으며 선택 모달은 제외했다.
오류 안내 보강 후 추가 시험은 4개 기록이다. 본 시험에서 외부 요청·CSP 위반·RHWP 자산 실패·
브라우저 pageerror는 모두 0건이다. 공개 fixture SHA-256 보존 검사도 통과했다.
수정 시간은 서버 DAV PROPFIND의 실제 응답을 사용하며, 목록 행의 표시 변경과
목록 페이지의 `performance.timeOrigin` 유지를 함께 검사해 전체 reload 없이 반영됨을 확인했다.
저장 바이트의 편집 텍스트를 WASM으로 다시 읽어 비교했다.

`artifacts/p4/{chromium,firefox}-{root,subdir}-{hwp,hwpx}.png`,
`*-readonly.png`, `*-error.png`, `*-files.png`를 생성했다.
Chromium 루트 열람 전용·오류와 Firefox 하위 경로 저장 완료 화면을 직접 확인했다.
브라우저가 제공하는 beforeunload 대화상자의 취소 후 동일 페이지와 활성 저장 UI가 유지되는지도 확인했다.

실행 중 Files 계정별 언어와 액션 title의 접근성 이름에 맞게 테스트 선택자를 보완했다.
목록 갱신 시험에서 DAV stat의 `details: false`가 NC 원시 속성을 버리는 문제를 찾아
`details: true`와 `response.data`를 사용하도록 고쳐 통과했다. 진행 중인 포커스 조회와
저장 알림이 겹치면 후속 조회를 예약하도록 했다. 오류 화면에서는 초기 열기 실패를
저장 결과 불명으로 안내하던 문구를 열기 단계와 손상/미지원 문서 안내로 나눴다.

원격 GitHub CI, 별도 스크린리더, 물리 브라우저 종료/강제 종료는 미검증이다.
P2 서버 로직은 바꾸지 않아 P2 전체 실행은 이번 단계에 반복하지 않았다.
참고 커밋: 이 보고서를 포함하는 `feat(files): P4 파일 열기 액션과 저장 후 목록 갱신 구현` 커밋.

## 보안·보존 검토와 한계

- 새 창은 `noopener,noreferrer`이며 window.opener를 공유하지 않는다. 알림에는 파일 내용·파일명·
  ETag·인증 정보가 없다. 채널은 웹루트로 분리한다. 열린 적 없는 ID는 알림 수신 시 무시한다.
- DAV는 목록 메타데이터만 읽는다. 문서 읽기/원본 쓰기는 기존 세션·CSRF·Node API·잠금·ETag 경로를
  사용한다. 클라이언트 액션과 canUpdate는 보안 근거가 아니다.
- 서버가 성공한 PUT 응답을 검증한 후에만 알리고 `notifySaved()`를 호출한다.
  목록 갱신 실패로 원본 저장 성공 판정을 변경하지 않는다. 타임스탬프를 현재 시각으로 추정하지 않는다.
- 이동·삭제·공유 회수 후 목록 행의 자동 제거는 구현하지 않는다. stat 실패/ID 불일치는 무시하며
  사용자가 Files를 새로고침한다. 열린 적 있는 파일만 추적한다. 팝업 허용 여부는 브라우저 설정을 따른다.
- 엔진 read-only, 복잡한 문서 무손실 보장, 즉시 draft 영속화, Ctrl+S, 내용 손실 차단,
  S3·분산 NC·강제 종료 복구는 P3의 제약과 P5/P6 잔여 범위를 유지한다.
- 호스트 API의 정수 ID 계약에 맞춰 JS 안전 정수 범위 밖 ID는 액션에서 제외한다.
  snowflake ID의 문자열 기반 서버/API 전체 전환은 별도 호환성 작업이다.

다음 작업: P5 저장 신뢰성·손실 보고·브리지 보강.
