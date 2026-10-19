# P7-06~08 출력 기능 구현·검증

작성일: 2026-10-18. 기존 `PLAN.md`·`appinfo/info.xml`·배포 감사 문서 변경을 유지한다.
커밋·정식 릴리스·외부 배포는 생성하지 않는다.

## 구현 범위

- P7-06: 파일 메뉴에서 현재 문서 첫 페이지 PNG 썸네일을 다운로드한다. 비율을 유지하며 긴 변 최대 320px로 렌더링한다. 브라우저 내부에서 생성하며 Nextcloud Files 목록의 서버 썸네일 공급자는 포함하지 않는다.
- P7-07: Word에서 열 수 있는 HTML 기반 `.doc` 다운로드와 브라우저 인쇄를 이용한 PDF 저장을 연결한다. 바이너리 DOC/DOCX 직렬화와 직접 PDF 바이트 다운로드는 지원하지 않는다. PDF 안내 후 인쇄 창에서 사용자가 ‘PDF로 저장’을 선택한다. DOC의 고급 서식 손실 가능성을 메뉴·상태·도움말에 명시한다.
- P7-08: 파일 메뉴 및 호스트·Studio의 Ctrl+P/⌘P에서 문서 전체 인쇄 미리보기를 연다. 미리보기 인쇄 버튼에서 실제 프린터를 선택한다. 팝업 차단은 RHWP 안내로 처리한다.

고정 업스트림 SDK·엔진 원본을 수정하지 않았다. `tools/studio-safety.mjs`의 자체 호스팅 브리지에서
기존 DOC 조립기·PDF/인쇄 명령과 Canvas 렌더러를 사용한다. 출력 전 지연 페이지 계산을 완료한다.
인쇄 전용 빈 셸은 `StudioController::printSurface()`와 `/print`에서 로그인 세션을 요구하며
`no-store`·`nosniff`·동일 오리진 정책을 유지한다. 문서 바이트를 서버에 업로드하지 않는다.
`tools/vite-studio.mjs`는 인쇄 문서에 자체 호스팅 글꼴 선언을 복제하여 한글 글꼴도 전달한다.
준비 중 미리보기를 닫거나 창이 백그라운드에 있어도 글꼴·화면 갱신 대기가 무한히 남지 않도록
닫힘 검사와 시간 제한을 추가한다. 글꼴 준비가 10초를 넘으면 인쇄를 중단하고 재시도하도록 안내한다.

`src/editor-entry.ts`에서 출력 중 중복 작업·저장·자동 저장을 막고 완료/취소/실패 시 컨트롤을 복원한다.
출력은 `notifySaved()`를 호출하거나 현재 저장 대상·ETag·dirty·복구 초안을 정리하지 않는다.
실패 후 원본 저장의 기존 안전성 검사는 그대로 적용한다. 읽기 가능한 문서의 로컬 출력은 쓰기 권한과 별개다.
파일 메뉴 닫기는 클릭 capture에서 수행하여 새로 열린 PDF 안내가 합성 Esc에 닫히는 문제를 방지한다.

## 검증 명령

```powershell
./tools/run-p7-output.ps1
# 이미 최종 번들을 생성한 경우
./tools/run-p7-output.ps1 -SkipBuild
```

기존 Docker·고정 업스트림·의존성·PHPStan 설치를 사용한다. `tools/p7-output-corpus.mjs`가 기존 기본
fixture를 보존하며 한글을 넣은 `test_samples/public/output-basic.hwp`·`.hwpx`를 생성·재열기한다.
이 공개 fixture를 시험 전용 Nextcloud 파일로 복사하고 시험 후 Nextcloud 복사본만 삭제한다.

## 판정과 증거

- Docker lint·TypeScript strict·단위 **20개 PASS**. `artifacts/p7-output-build.log`.
- NC 35 루트·하위 경로 실제 OCP 선언의 PHPStan level 5 PASS. `artifacts/p7-output-nextcloud-phpstan.log`, `artifacts/p7-output-nextcloud-subdir-phpstan.log`.
- 기존 저장 메뉴 회귀 Chromium·Firefox PASS. 실제 저장·Ctrl+S·자동 저장과 포커스·충돌·사본·읽기전용. `artifacts/p7-output-menu-regression.log`.
- 인쇄 셸의 미인증 401 거절·로그인 200·no-store/nosniff/CSP 양 경로 PASS. `artifacts/p7-output-shell.log`.
- **NC 35 루트·하위 경로 × Chromium·Firefox × HWP·HWPX 8조합 PASS.**
  `artifacts/p7-output/results.json`, `artifacts/p7-output-e2e.log`, `artifacts/p7-output-subdir-firefox.log`.
  최초 전체 실행에서 7조합 통과 후 마지막 시험 복사본 생성이 이전 페이지의 CSRF 토큰 재사용으로 거절됐다.
  페이지 이동 후 현재 토큰을 다시 읽도록 시험 코드를 보정하고 하위 경로 Firefox 2조합을 재실행해 모두 통과했다.
  PNG 시그니처·크기·실제 픽셀, DOC 이름·Word HTML·편집 텍스트, PDF 안내 취소·인쇄 호출과 한글 내용,
  미리보기·자체 호스팅 글꼴·Ctrl+P, 원본 SHA-256·dirty 유지, 실패 후 컨트롤 복원과 외부 요청/CSP/자산 오류를 검사한다.
- Chromium은 미리보기의 CSS 페이지 크기를 사용한 실제 PDF 바이트도 생성한다. `artifacts/p7-output/*.pdf`.
  브라우저 네이티브 인쇄는 자동 시험에서 대체하여 호출과 전달 문서를 검증한다. 실제 프린터 장치와 OS PDF 저장 대화상자 조작은 **미검증**이다.

최종 후보 패키지는 다음 명령으로 생성하고 실행 파일 SHA-256·대응 소스·전체 manifest·체크섬·고지·SBOM을 검사한다.

```sh
docker compose -f compose.yaml -f compose.p1.yaml -f compose.p6.yaml run --rm node sh -c 'node tools/p7-output-record-runtime.mjs && npm run package && node tools/p7-verify-package.mjs artifacts/p7-output-tested-runtime-manifest.sha256'
```

별도의 출력 시험 기준을 사용하며 과거 P6/P7 기준을 덮어쓰지 않는다. 기존 후보 파일명은
`artifacts/nc-rhwp-editor-0.0.1-candidate.tar.gz`이며 정식 서명·태그 상태로 승격하지 않는다.
패키징에는 `compose.p6.yaml`의 읽기 전용 Cargo 캐시가 필요하다. 이를 빠뜨린 최초 실행은
고지 수집 단계에서 차단되었고, 해당 볼륨을 포함하여 다시 실행한다.

## 한계와 후속 작업

NC 33/34 및 S3에서 이번 출력 기능의 별도 실행, 복잡한 실문서 전체 외관과 한컴/Word 대조,
혼합 판형·대용량 인쇄, 실제 프린터별 출력 품질은 미검증이다. 기존 P6 운영 배포 게이트를 유지한다.
브라우저·프린터의 여백·배율·용지 선택과 로컬 글꼴 대체에 따라 출력 외관이 달라질 수 있다.
서버 Files 목록 썸네일 공급자, 바이너리 DOC와 직접 PDF 직렬화가 필요한 경우 별도 확장이 필요하다.
