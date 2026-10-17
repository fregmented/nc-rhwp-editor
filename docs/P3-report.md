# P3 — RHWP↔Nextcloud 열기·수동 저장 통합

단계: P3-01~P3-09. 작성일: 2026-10-17 (Asia/Seoul).
기준 커밋: `80b7212`(P2). 이 보고서는 그 위의 P3 변경과 검증을 다룬다.

## 변경점과 근거

- `EditorController`, `/editor/{fileId}`, `templates/editor.php`, `css/editor.css`: 인증된 편집 화면과
  한국어 상태·저장·사본 다운로드·최신 원본 새 창 링크를 추가했다. NC base 레이아웃에서
  표준 CSRF 토큰과 웹 루트 설정을 제공받으며, 데이터 API의 CSRF 검증은 유지한다.
- `src/api/nextcloud-file-client.ts`: `@nextcloud/axios` 2.6.0, router 3.2.0을 고정했다.
  메타/content ETag 일치, 서버 포맷, PUT JSON과 헤더의 최신 ETag를 확인한다.
  응답이 유실되거나 잘못되면 이전 토큰과 편집 내용을 유지한다.
- `src/adapters/rhwp-adapter.ts`: 고정 SDK의 동일 오리진 mount, `chrome=embed`, load,
  원본 포맷 export, `notifySaved`, destroy를 감싼다. SDK/Studio 소스 수정은 없다.
- `src/editor-entry.ts`: 수동 저장과 중복 실행 차단, 저장 중 iframe 입력 잠금·호스트 포커스,
  성공 후에만 저장 완료 통지, 실패 후 재시도·사본 확보를 구현했다. 저장 완료 통지 자체가
  실패한 경우 서버 저장 실패와 구분한다.
- `DocumentService`: NC 원래 ETag와 잠금 안에서 읽은 바이트 SHA-256을 합성한 앱 revision을 사용한다.
  기존 검증용 스냅샷을 재사용하므로 문서 전체를 PHP 메모리에 추가 적재하지 않는다.
- `tools/run-p3.ps1`, Vite 설정, E2E·PHP 회귀 검사, CI, README/API 계약/PLAN을 갱신했다.

## 실행 중 발견·수정한 문제

1. NC 최초 실행 안내창이 저장 버튼을 가렸다. 일반 사용자 레이아웃에서는 더 큰 문제가 있었다.
   세션이 실제 만료되면 NC core의 세션 감시기가 로그인으로 이동한다. 별도 Docker 진단에서
   `User session was terminated, forwarding to login page`와 beforeunload를 관찰했다.
   편집기에는 공개 `RENDER_AS_BASE` 레이아웃을 적용해 자동 이동과 앱 전역 부가 UI를 피했다.
   컨트롤러의 세션·2FA 제한은 유지한다.
2. NC Local의 native ETag는 mtime/inode/device/size를 바탕으로 계산한다. 같은 수정 시각·크기의
   서로 다른 바이트가 같은 native ETag를 반환하는 상황을 PHP에서 재현했다.
   잠금 안의 내용 해시를 합성한 토큰으로 보강하고 stale 쓰기의 412·원본 보존을 확인한다.
   이전 P2 토큰을 가진 창은 업데이트 후 최신 원본을 다시 열어야 한다.
3. 바이트와 NC revision이 모두 같은 재저장은 반환 토큰이 같을 수 있으므로 토큰의 단순
   변경 여부를 성공 조건으로 쓰지 않는다. 성공 상태·응답 메타데이터·헤더 일치를 검증한다.
4. Firefox의 Playwright 프로토콜 새로고침은 종료 경고를 우회했다. 시험을 페이지의
   `location.reload()` 경로로 바꿔 실제 beforeunload 대화상자를 확인·취소하고,
   `performance.timeOrigin`과 활성 편집 화면이 그대로인지 검증한다.

## 실행 환경과 재현

NC `35.0.0.10` / PHP `8.5.10`, RHWP `0.8.7` 고정 커밋,
SQLite·로컬 스토리지, Docker 내부 HTTPS 및 자체 서명 인증서 허용.
이미지 digest는 `compose.yaml`, `compose.p1.yaml`에 고정했다.
빌드 Node `24.14.0`, Playwright `1.58.2` 이미지의 Chromium/Firefox를 사용한다.

```powershell
# 기존 P1 환경. 새 환경은 -SkipP1을 생략한다.
./tools/run-p3.ps1 -SkipP1

# 서버 revision 변경의 P2 전체 회귀 검사
./tools/run-p2.ps1 -SkipP1

git diff --check
```

`run-p3.ps1`은 Docker 의존성 설치·strict TS·SDK 계약·편집기 번들,
루트/하위 경로 PHP lint·설치·revision 회귀·공개 fixture 사본 준비,
캐시를 위한 테스트 NC 재시작, 실제 브라우저 시험을 수행한다.
원본은 읽기 전용 `/test_samples/public`을 사용한다. P2의 `rhwp-p2` 사본과
독립 `rhwp-p3-revision/same-size.hwp`만 수정한다.

## 검증 결과

**최종 판정: PASS.** 아래 검증은 모두 Docker에서 실행했다. 미실행은 PASS로 간주하지 않는다.

| 검사 | 결과 | 증거 |
|---|---|---|
| strict TS·SDK 계약·Vite 편집기 빌드 | PASS | `artifacts/p3-build.log` |
| PHP lint·NC 앱 설치, 루트/하위 경로 | PASS | `artifacts/p3-*-install.log` |
| native ETag 재사용·앱 토큰 구분·stale 412·원본 보존 | PASS | `artifacts/p3-*-revision.log` |
| Chromium·Firefox × 루트·하위 경로 × HWP·HWPX | PASS (8개 왕복 조합) | `artifacts/p3-e2e.log`, `artifacts/p3/results.json` |
| P2 전체 서버/API 회귀 | PASS | `artifacts/p2-*.log`, `artifacts/p2/{normal,mutated}.json` |
| Git diff 공백·충돌 표식 검사 | PASS | `git diff --check` |

P3 결과 JSON은 브라우저/경로별 4개씩 총 16개 기록이다. 포맷별 왕복 8개,
충돌·실패/draft/종료 묶음 4개, 읽기전용·무권한·네트워크/CSP 묶음 4개를 포함한다.
각 조합의 외부 요청·CSP 위반·Studio 실패 자산 응답은 모두 0건이다.
`artifacts/p3/{chromium,firefox}-{root,subdir}.png` 화면을 확인했다.
공개 원본 fixture의 SHA-256 보존 검사도 통과했다.
P2 회귀에서는 루트·하위 경로의 PHP 잠금·실패 주입·원본 복원·영속 복구본 검사,
두 브라우저의 세션/CSRF/ACL/형식/ETag/크기/경쟁 저장 및 이동·삭제·공유 회수 검사를 통과했다.
NC versions도 루트 167개·하위 경로 137개 기록을 확인했다(반복 시험의 누적 수치).

브라우저 시나리오는 실제 키보드 편집·원본 포맷 PUT·재열기 후 사본 재export의
편집 텍스트와 기존 텍스트를 WASM으로 읽어 비교한다. 최초 PUT 응답 전 draft 보존,
입력/중복 클릭 차단, 성공 후 draft 삭제·dirty 해제, 다음 편집 실패 후 최신 ETag로
재시도를 확인한다. 다른 writer의 실제 PUT 뒤 stale 충돌, 네트워크 차단·401·500·
ETag 누락 성공 응답·실제 쿠키 만료에서 원본 및 이미 생성된 draft 보존을 검사한다.
사본 다운로드는 dirty를 해제하지 않으며 실제 새로고침 경고를 취소하면 편집 화면이 유지된다.
별도 B 계정의 읽기전용 UI·클라이언트 저장 차단·타인 파일 열기 거절도 포함한다.

## 보안·데이터 손실 검토 및 남은 범위

- 세션·ACL·서버 Node 경로·If-Match 잠금·복구본 정책을 유지한다. 클라이언트의 권한 플래그는
  UI 힌트이며 최종 저장 권한은 서버가 검사한다. 파일명은 `textContent`/HTML escape로 표시한다.
- PUT 성공 JSON/ETag 확인 전에 `notifySaved()`를 호출하지 않는다. export·다운로드·
  네트워크 실패·충돌·오류 응답에서는 편집기와 draft를 정리하지 않는다.
- 자동복구 draft는 Studio 기본 idle 백업(통상 10초 이후)에 의존한다. 모든 입력의 즉시
  영속화, 계정/fileId별 복구 UX, 브라우저 강제 종료 직전의 저장은 보장하지 않는다.
  embed에서는 기본 복구 선택창을 띄우지 않으므로 현재 창 유지와 사본 다운로드가 주 복구 경로다.
- 정확한 일반 키 입력 dirty·종료 경고는 Studio 내부 구현을 사용한다. 호스트는 작업 진행·실패·
  다운로드 이후 보수적 종료 경고를 더한다. SDK agent 이벤트를 일반 dirty로 오용하지 않는다.
- SDK에 엔진 read-only 옵션이 없어 열람 전용에서도 로컬 편집과 사본 다운로드는 가능하다.
  호스트 원본 저장은 차단한다. Ctrl+S의 호스트 저장 연결은 P5에 남긴다.
- 복잡한 개체·암호화 문서·전체 무손실 보증·손실 보고 브리지/차단 정책은 P5/P6 미검증이다.
  화면에서 시험 단계와 내용·서식 손실 가능성을 안내한다. 보호 문서는 기존 서버 정책으로 저장을 막는다.
- 분산 NC/Redis/Primary S3, 물리 장애·강제 종료, 원격 GitHub CI는 이번 로컬 검증 범위가 아니다.

다음 작업: P4 Files 액션과 화면 UX, P5 손실 보고·저장 신뢰성 보강.
