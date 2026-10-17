# P5 저장 신뢰성·브리지 보강

단계: P5-01~P5-10. **2026-10-18 PASS: 정의한 공개 코퍼스와 로컬 Docker 범위.**

2026-10-18 사용자 요청으로 앱 ID 변경·Save As·자동저장을 이번 작업에 추가했다.

## 변경점과 근거

- 고정 SDK `exportHwp/ exportHwpx`는 바이트만 반환하며 `ContentLossReport`를 노출하지 않는다.
  `WasmBridge.exportHwpWithReport/exportHwpxWithReport`는 바이트와 보고서를 같은 WASM 결과에서 꺼낸다.
- `tools/studio-safety.mjs`와 Vite transform이 자체 호스팅 Studio의 기존 공개
  `rhwpStudio`에 `nextcloudSafety` v1을 추가한다. 업스트림 체크아웃·SDK·WASM은 변경하지 않는다.
  같은 오리진을 강제한 어댑터만 이 API를 사용한다. 별도 postMessage 수신기나 외부 URL은 추가하지 않는다.
- 호스트만으로는 보고서와 일반 dirty 상태를 얻을 수 없어 빌드 확장이 필요하다.
  범위는 보고서 포함 export, dirty 구독/조회로 한정했다. Ctrl+S는 같은 오리진 문서의
  capture listener로 연결하여 SDK RPC·엔진 단축키를 수정하지 않는다.
  공개 SDK의 `onDocumentChanged`를 일반 편집 이벤트로 오용하지 않는다.
- 원본 저장은 보고서 schema/format/count, 실제 바이트, 손실 0건을 확인한다.
  HWP의 `exportHwpVerify()`도 검사하지만 `recovered`는 **페이지 수 일치**일 뿐이다.
  실제 업로드할 artifact 바이트를 별도 문서로 재로드해 구조를 비교한다.
- `tools/document-structure.mjs`는 본문 텍스트, 글꼴, 글자 속성, 섹션/문단 구조,
  개체 종류, 표 속성, 수식, 머리말/꼬리말, 각주, 그림 속성과 이미지 바이트를 비교한다.
  차이·알 수 없는 개체·검사 예외는 원본 저장을 차단한다.
  검사 비용을 제한하기 위해 본문 글자 위치 100,000개를 넘으면 차단한다.
- 실제로 손실 보고 0건인 표의 여백·배치와 일부 HWPX 서식 변경을 재현했다.
  이 조합을 성공으로 처리하지 않고 구조 비교로 차단한다. 비교 지표가 같은 경우에도
  모든 의미 구조나 원본 프로그램과의 외관 동일성을 증명하지는 않는다.
- 서버는 원본과 업로드 컨테이너를 잠금 안에서 재검사한다. 기존 암호/배포/DRM/서명 차단에
  HWPX 사용자 문서 속성 차단을 추가했다. 제목 등 보존을 입증하지 못한 속성이 있으면
  `canUpdate=false`이며 우회 PUT도 거절한다. `content.hpf`도 XML 안전성 검사에 포함한다.
- 오류 주입 중 NC의 legacy hook이 일반 예외를 삼켜 typed 검증 이벤트를 건너뛰고도
  쓰기를 계속할 수 있음을 발견했다. `WriteGuard`를 요청 동안 마지막 legacy write hook에
  연결해 검증 콜백 누락 시 **물리 쓰기 전** `HintException` 기반 503으로 중단한다.
  고정 NC 35 `OC_Hook::emit`, `View::emit_file_hooks_pre`의 순서에 근거하며 스토리지는 우회하지 않는다.
  callback은 작업 종료 시 제거한다. 실제 quota의 공개 오류가 전파된 경우에는 507을 유지한다.
  일반 예외를 NC가 삼키는 경우에는 원인을 추정하지 않고 검증 누락 503으로 거절한다.
- 저장 실패·차단·사본 다운로드는 `notifySaved`를 호출하지 않는다. 검증된 서버 성공 뒤에만
  기존 dirty/draft 정리를 수행한다. 호스트 종료 경고도 Studio dirty 구독으로 보강했다.
- 최종 앱 ID/표시명/배포 폴더는 `nc-rhwp-editor`이며 라우트·JS·스타일·설치 스크립트를 맞췄다.
  PHP namespace `OCA\Rhwp`와 고정 SDK 이름은 유지한다. NC 35 `cleanAppId`에서 하이픈 허용을 확인했다.
  기존 개발 앱은 비활성화하며 설정·복구본·사용자 원본 파일을 삭제하지 않는다.
- 자동저장은 사용자 선택 시 30초마다 dirty 문서만 저장한다. 기본 꺼짐, 재열기 시 꺼짐이다.
  동일한 export·revision·중복 방지·완료 통지를 사용하며 실패 시 반복 저장을 중지한다.
- `PUT /api/files/{fileId}/copy?name=...`는 `If-None-Match: *`, CSRF, 원본 읽기와 부모 CREATE,
  같은 확장자·안전한 이름·보호 정책을 검사한다. 원본 revision 충돌 뒤에도 명시적 새 사본을
  만들 수 있도록 원본의 최신 revision 일치를 요구하지 않지만, 원본 접근권한은 다시 검사한다.
  대상별 앱 잠금과 NC core target 잠금 내 `nodeExists` 재검증을 조합하여 기존 파일 덮어쓰기를 막는다.
  `newFile` 자체는 존재하는 파일을 덮어쓸 수 있으므로 이름 사전검사만으로 안전하다고 가정하지 않는다.
  별도 프로세스의 실제 Node 생성 경합으로 core 잠금 차단을 검증한다.
  성공 후 실제 바이트 SHA-256·새 ETag를 확인하고 현재 편집 창을 새 ID로 전환한다.

## 재현 명령과 증거

```powershell
./tools/run-p5.ps1 -SkipP1
./tools/run-p5.ps1 -SkipP1 -SkipBuild # 성공한 빌드 재사용, PHP/브라우저 재검증
./tools/run-p3.ps1 -SkipP1
./tools/run-p2.ps1 -SkipP1
./tools/run-p4.ps1 -SkipP1
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/p5-extra.mjs
git diff --check
```

환경은 기존 P1의 NC 35.0.0.10 / PHP 8.5.10 / Node 24.14.0 / RHWP 0.8.7 Docker 컨테이너를 사용한다.
브라우저는 고정 Playwright 1.58.2 이미지의 Chromium·Firefox, 스토리지는 Local·SQLite 잠금이다.
`-SkipP1`을 생략하면 P1 환경을 준비한다. 검증은 공개 `test_samples/public/`의
복사본만 NC 테스트 폴더에 저장하며 P0 원본은 SHA-256으로 보존을 확인한다.

| 검증 | 실제 결과 |
|---|---|
| 타입·SDK·저장 안전성 단위 테스트 | PASS: strict TS, SDK export 계약 1개, 저장 차단 12개, 고정 입력 61개 SHA-256 |
| 실제 WASM 개체 7종 × HWP/HWPX | PASS: 14개 중 정의 지표 보존 7개·구조/서식 차이 저장 차단 7개; 표·HWPX 서식 변경 재현 |
| 실제 암호화 HWP/HWPX 열기 및 서버 수정 차단 | PASS: 암호 없이 열기 거절, 공개 시험 암호로 열기; 서버 수정 거절 |
| 문서 속성 원본 수정 차단 | PASS: 사용자 제목이 있는 HWPX canUpdate=false, 우회 쓰기 거절 |
| Node 경계 quota/스토리지 예외 및 복귀 재시도 | PASS: typed 검증 누락 503·공개 quota 507, 원본 보존·요청 종료 후 재시도 |
| Chromium·Firefox × 루트·하위 경로 Ctrl+S/dirty/충돌/중단/507 | PASS: HWP/HWPX 8조합, A/B 두 창 충돌·commit 후 응답 유실 및 stale 재시도 포함 |
| P2/P3/P4 회귀 | PASS: P2 PHP/API/versions/회수·이동·삭제, P3 8조합 저장·실패·draft·종료, P4 8조합 Files 갱신 및 오류 4조합 |
| 사본 생성·경로/충돌/보호/외부 Node 생성 경합 | PASS: 새 ID·바이트·원본 보존, 409/422/428, 별도 PHP Node 생성 LOCKED |
| 자동저장·실패 중지·사본 저장 대상 전환·읽기 공유 사본 | PASS: 최종 8조합 및 편집 포커스 복원; Playwright 가상 시간으로 실제 30초 interval 실행; CSRF·동시 생성 경합·읽기 공유 사본 포함 |

로그: `artifacts/p5-*.log`, `artifacts/p5/corpus.json`, `artifacts/p5/e2e.json`,
추가 기능은 `artifacts/p5/extra.json`, 최종 정적 검사는 `artifacts/p5-final-static.log`,
서버 재검사는 `artifacts/p5-nextcloud-final-php.log`·`p5-nextcloud-subdir-final-php.log`다.
최종 포커스/UI 재검사는 `artifacts/p5-extra-final.log`, P2/P3/P4는 각각
`artifacts/p5-p2-regression.log`·`p5-p3-final-regression.log`·`p5-p4-regression.log`에 기록했다.
브라우저 스크린샷·사본은 `artifacts/p5/`에 남긴다. 로그/산출물은 Git 제외 경로다.
참고 기준 커밋: `9ea3430` (P4). 이 보고서는 P5 구현·검증 변경과 함께 커밋한다.

## 포맷별 지원 범위와 남은 위험

| 입력/기능 | 정책 |
|---|---|
| 기본 HWP/HWPX | 같은 형식으로 검증 후 저장 |
| 내용 손실 보고, 구조·서식 변경, 알 수 없는 개체 | 원본 저장 차단, 편집 상태 유지, 명시적 사본 다운로드 |
| 암호화·배포·DRM·서명 | 원본 수정 금지; 보호 컨테이너 종류에 따라 열기도 거절 |
| HWPX 사용자 제목 등 문서 속성 | 열람 전용, 서버 원본 수정 차단 |
| 읽기전용 공유 | 원본 저장 차단, 사본만 가능 |
| 검사 한도 초과 | 원본 저장 차단 |

- 사본은 구조 변경 가능성이 있는 바이트이며 원본과 같은 보존 보증이 없다. UI에 명시한다.
- serializer 보고와 엔진 IR 비교는 **입력 파싱 시 이미 누락된 모든 내용**을 검출하지 못한다.
  HWP의 모든 문서 속성, 복잡한 복합 개체, 병합/중첩 표, 한컴 외관 비교는 미검증이다.
- quota/스토리지 예외 주입은 애플리케이션 경계 검증이다. 실제 디스크 고갈/분리, 강제 종료,
  분산 NC/Redis/Primary S3 장애는 시험하지 않았다. P6 게이트로 남긴다.
- PHP 프로세스 내 재시도 시험에서는 NC 요청 종료에 해당하는 `ILockingProvider::releaseAll()`을
  호출한 뒤 재시도한다. 앱 코드가 다른 요청/작업의 잠금을 강제로 정리하는 동작은 추가하지 않았다.
- 파일 ID별 draft 복구 UX, 엔진 read-only, 다른 폴더 선택·포맷 변환은 구현 범위가 아니다.
- 새 사본 생성 후 서버 오류/응답 유실 시 지정 이름의 파일이 남거나 불완전할 수 있다.
  기존 원본·기존 대상은 덮어쓰지 않고, dirty/draft를 유지하며 생성 여부를 확인하도록 안내한다.
- Files의 기존 열린 행 갱신은 유지하지만, Save As의 새 행 생성 알림은 구현하지 않았다.
  새 파일은 해당 폴더 목록을 새로고침하여 확인한다.
- 저장 검증은 정상 호스트 편집 흐름의 안전장치다. 사용자가 직접 보낸 유효 바이너리의
  전체 의미 보존을 PHP에서 증명하는 서버 문서 엔진을 추가하지 않는다.

보안·데이터 보존 검토: 새 API도 로그인 세션·CSRF·읽기/생성 ACL을 강제하며 외부 자격증명은 추가하지 않았다.
정의한 손실 사례·충돌·실패에서 원본 덮어쓰기 없이 차단하거나 원본 바이트를 보존했고,
P3 회귀에서 실제 복구 draft의 실패 후 보존·성공 후 정리도 재확인했다.
다음 작업: P6 설치 패키지·배포 라이선스/SBOM·Primary S3·운영 장애 검증.
