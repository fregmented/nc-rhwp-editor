# P7-09 로컬 글꼴 불러오기

작성일: 2026-10-18. P7-06~08과 기존 사용자 변경을 유지한다. 커밋·정식 태그·외부 배포는 생성하지 않는다.

## 변경 사항

파일 메뉴의 **로컬 글꼴 불러오기…**에서 다음 기능을 제공한다.

- 설치 글꼴 감지: Chromium 계열에서는 사용자가 버튼을 누른 때에만 Local Font Access API를 호출한다. 브라우저 허용이 필요하다. Firefox에서는 현재 문서의 글꼴 후보 존재만 확인한다. 전체 설치 글꼴 목록 조회나 설치 글꼴 바이트 읽기를 보장하지 않는다.
- TTF/OTF 파일 불러오기: 현재 창의 메모리에서만 사용한다. 별도 서버 업로드·IndexedDB 보관·원본 HWP/HWPX 내 글꼴 바이트 포함은 없다. 글꼴 선택 목록에 이름을 추가하며 사용자가 글꼴을 적용한 경우에만 문서 서식이 변경된다. 새 창·새로고침·문서 재열기에서는 파일을 다시 선택한다.
- 삭제: 현재 창의 파일 글꼴·FontFace·메모리 URL과 같은 오리진의 브라우저 설치 글꼴 감지 기록을 정리한다. 문서에 이미 적용한 글꼴 이름은 유지하며, 사용 가능한 대체 글꼴로 표시한다. 공용 브라우저에서는 감지 기록을 지울 수 있다.

파일당 16 MiB, 창당 최대 16개·합계 64 MiB로 제한한다. TTC/WOFF는 지원하지 않는다.
단일 TTF/OTF 시그니처·내부 이름·OS/2 두께/기울임 정보·브라우저 FontFace 파싱을 확인한다.
동일 family·두께·기울임의 중복 입력은 거절한다. 이름은 텍스트 노드로 표시한다.
권한 거절·취소·손상·과대 파일은 원본과 기존 편집·불러온 글꼴을 보존한다.

## 구현 근거와 파일

`tools/studio-fonts.mjs`는 고정 RHWP의 기존 감지·SFNT 이름 파서·호스트 글꼴 공급자를 사용한다.
`tools/studio-safety.mjs`에서 자체 호스팅 Studio에만 `nextcloudFonts` 브리지를 추가한다.
`tools/vite-studio.mjs`는 SFNT 이름 파서의 export와, 불러온 파일 목록에 없는 글꼴의 기존 로컬 감지 fallback을 연결한다.
SDK·고정 업스트림 원본을 변경하지 않는다. 렌더러에는 기존 `setHostFontProvider()`로 메타데이터·바이트를 제공한다.
설치 글꼴 감지의 기존 로컬 저장 정책은 유지하며 파일 바이트는 저장하지 않는다.

`src/adapters/rhwp-adapter.ts`·`src/editor-entry.ts`·`templates/editor.php`·`css/editor-menu.css`가
메뉴·상태·파일 입력을 제공한다. 글꼴 준비 중 원본 저장·자동 저장·다른 출력의 중복 실행을 막는다.
글꼴 불러오기·삭제는 현재 글꼴 선택값을 유지하며 `notifySaved()`·문서 교체·dirty 해제·복구 초안 삭제를 호출하지 않는다.
읽기 전용 문서에서도 글꼴 표시 설정은 사용할 수 있으며 서버 저장 권한은 기존 정책을 따른다.

인쇄 문서에는 자체 호스팅 글꼴 선언과 현재 선택한 파일 글꼴의 선언을 복제한다.
`StudioController`의 Studio/인쇄 셸에서만 CSP `font-src`에 `blob:`을 추가한다.
외부 도메인·스크립트 정책은 확대하지 않는다. 원본 파일 API·권한·조건부 저장 계약을 유지한다.

## 실행과 판정

```powershell
./tools/run-p7-fonts.ps1
# 최종 번들을 이미 빌드한 경우
./tools/run-p7-fonts.ps1 -SkipBuild
```

Docker의 기존 NC 35 루트·`/nextcloud` 환경과 공개 `test_samples/public/output-basic.hwp`·`.hwpx`의
시험용 Nextcloud 복사본을 사용한다. 글꼴 파일은 고정 업스트림의 OFL NotoSansKR-Regular.ttf와 SourceHanSerifK-OldHangul-subset.otf다.
공개 원본 fixture는 덮어쓰지 않는다.

- Docker lint·strict TypeScript·기존 단위 20개·Studio/호스트 빌드 **PASS**: `artifacts/p7-fonts-build.log`.
- 실제 NC OCP 타입의 양 경로 PHPStan **PASS**: `artifacts/p7-fonts-nextcloud-phpstan.log`, `artifacts/p7-fonts-nextcloud-subdir-phpstan.log`.
- **NC 35 루트·하위 경로 × Chromium·Firefox × HWP·HWPX 글꼴 8조합 PASS**:
  `artifacts/p7-fonts/results.json`, `artifacts/p7-fonts-e2e.log`, `artifacts/p7-fonts-subdir-firefox.log`.
  사용자 클릭 전 조회 0·실제 Chromium 감지·Firefox 문서 후보 확인·TTF 선택/적용·중복/손상/과대 파일·권한 거절·인쇄 글꼴 전달·삭제·원본 SHA-256/dirty 보존을 확인한다.
  Chromium 허용은 Playwright 권한 설정을 사용하고 거절은 `NotAllowedError` 주입으로 검사한다.
  사용자가 명시적으로 저장한 뒤 텍스트·글꼴 이름을 WASM으로 재열기하고, 새로고침 뒤 파일 글꼴 메모리 미보관을 확인한다.
- PNG·DOC·PDF·인쇄 출력 회귀 **8조합 PASS**: `artifacts/p7-output/results.json`, `artifacts/p7-fonts-output-regression.log`.
- 저장·자동 저장·사본·충돌·읽기 전용과 글꼴 버튼 사용 가능 회귀 **Chromium·Firefox PASS**: `artifacts/p7-fonts-menu-regression.log`.
- `git diff --check`로 공백 오류를 검사한다. 최종 PASS/미검증 범위는 아래 한계를 함께 따른다.

최초 최종 매트릭스는 7조합 통과 뒤 마지막 저장이 인증 안내로 중단됐다. 응답 기록에서
NC의 `412 {"message":"CSRF check failed"}`를 확인했다. 최종 앱 코드를 유지한 채 하위 경로 Firefox
2조합을 분리 재실행했고, 기존 `@nextcloud/axios`의 공식 토큰 갱신·재시도 후 저장·재열기를 통과했다.
추가 반복에서는 갱신 뒤에도 거절되는 경우가 있었고, 마지막 분리 실행은 두 형식 모두 PASS였다
(`artifacts/p7-fonts-cookie-check.log`). 간헐 인증 거절의 재현 안정성이 완전히 해결되었다고 주장하지 않는다.
실패 시 dirty·원본 보존도 유지했다. 서버 CSRF 검사를 완화하거나 별도 토큰을 만들지 않았다.

회귀 시험에서는 기본 로그인 복귀 때 다른 앱 Text의 자동 복구 응답 412가 섞이거나 로그인 대기가
만료되는 경우를 확인했다. 실제 LoginController의 `redirect_url` 계약에 따라 복귀 경로를 명시한
출력 회귀는 통과했다. 글꼴·출력 시험은 기본 페이지 초기화 뒤 현재 페이지의 서버 발급 토큰을 사용한다.
저장 메뉴 단독 시험은 앱의 빈 인증 셸에서 시작하고, `tests/e2e/fixture-session.mjs`가 인증된
서버 HTML에서 fixture 토큰을 읽어 다른 앱 JS를 실행하지 않는다. 제품의 인증·CSRF 처리 코드는 변경하지 않는다.
재개 실행은 `FONT_BASE`·`FONT_BROWSER`·`FONT_RESUME=1`로 기존 성공 조합을 유지할 수 있으며,
기본 실행은 이전 결과를 재사용하지 않는다.

## 설치 후보

글꼴 8조합·출력 8조합 완료 후 별도 실행 파일 SHA-256 기준으로 후보를 갱신한다.

```sh
docker compose -f compose.yaml -f compose.p1.yaml -f compose.p6.yaml run --rm node sh -c 'node tools/p7-fonts-record-runtime.mjs && npm run package && node tools/p7-verify-package.mjs artifacts/p7-fonts-tested-runtime-manifest.sha256'
```

기존 후보 파일명 `artifacts/nc-rhwp-editor-0.0.1-candidate.tar.gz`를 사용한다.
이전 P6/P7 출력 시험의 기준 파일은 덮어쓰지 않는다. 고지·SBOM·대응 소스·manifest·체크섬을 검사한다.

## 한계

운영체제별 전체 설치 글꼴·네이티브 권한 대화상자 UI, 모든 상용/가변/복합 글꼴과 복잡한 실문서 외관,
NC 33/34와 S3의 이번 글꼴 기능 별도 실행, 실제 프린터 출력은 미검증이다.
시험 환경의 하위 경로 Firefox에서는 위의 간헐 CSRF 거절 이력이 남아 있으며, 실패 때 창을 유지하고
다시 로그인·재시도하는 기존 복구 안내가 적용된다. 무조건적인 저장 성공을 보장하지 않는다.
Firefox의 설치 후보 확인만으로 CanvasKit이 OS 글꼴 바이트를 사용할 수 있다고 주장하지 않는다.
파일 선택 경로는 두 브라우저에서 별도로 검증한다. 글꼴 파일의 사용 권한은 사용자가 확인하며 외부 재배포 기능은 제공하지 않는다.
글꼴 불러오기가 HWP/HWPX의 모든 레이아웃·서식 무손실 보존을 보장하지 않으며 기존 저장 차단 정책과 P6 운영 게이트를 유지한다.
