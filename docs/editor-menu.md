# 편집기 저장 UI를 RHWP 파일 메뉴로 통합

2026-10-18. P4 UX 보완. 상단 저장·안내 패널을 제거해 RHWP가 창 전체를 사용한다.

## 변경

- `templates/editor.php`: 저장·사본·자동 저장·복구 링크를 숨겨진 초기 UI로 구성한다. 이름 입력과 긴 안내는 파일 메뉴 안에서 펼친다. 별도 모달은 사용하지 않는다.
- `src/adapters/editor-menu.ts`: 동일 오리진 RHWP의 기존 파일 메뉴와 상태줄에 실제 호스트 DOM을 옮긴다. 업스트림·SDK 수정 없이 기존 저장 이벤트와 권한 검사를 유지한다.
- `src/editor-entry.ts`: 메뉴 설치, 파일명 탭 제목, 하단에서 저장 실패 전체 메시지 표시, 다른 이름 저장 후 입력 영역 접기, 자동 저장 후 입력 초점 복원을 연결한다.
- `css/editor*.css`: 창 전체 편집기, RHWP 테마를 따르는 메뉴·내부 입력 영역, 한 줄 상태와 줄바꿈한 실패 메시지 표시.
- 기존 P3~P6 브라우저 테스트는 공통 `editorControl()`로 로딩/열기 실패 시 호스트와 정상 로드 후 iframe 내부 UI를 조회한다. 메뉴 동작은 새 `editor-menu.mjs`로 검증한다.

## 검증 환경과 명령

Docker Compose의 고정 Node 24.14.0-bookworm, Playwright 1.58.2-noble 및 Nextcloud 35.0.0-apache 이미지 사용. 정확한 digest는 `compose.yaml`, `compose.p1.yaml` 참조.

```sh
docker compose -f compose.yaml -f compose.p1.yaml run --rm node sh -c 'npm run lint && npm run test:unit && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-editor.mjs'
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/editor-menu.mjs
docker compose -f compose.yaml -f compose.p1.yaml run --rm -e EDITOR_TEST_BASE=https://nextcloud-subdir/nextcloud browser node tests/e2e/editor-menu.mjs
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/p4-errors.mjs
docker compose -f compose.yaml -f compose.p1.yaml run --rm node sh -c 'for test in tests/e2e/*.mjs; do node --check "$test" || exit 1; done'
```

## 결과와 범위

- 타입 검사, 단위 13개, 호스트 번들 빌드 통과. `artifacts/editor-menu/checks.log`.
- 루트·하위 경로의 Chromium·Firefox에서 전체 화면, 파일 메뉴, 도움말, 이름 입력, 자동 저장 토글, 사본 다운로드, 원본 저장, Ctrl+S, 412 충돌 안내, 다른 이름 저장, 읽기 전용 검증. DAV에 공개 fixture 복사본을 만들고 삭제하며 `test_samples/` 원본은 수정하지 않는다.
- 열기 실패(손상 문서·초기 서버 오류) 4개 조합 통과. `artifacts/p4/errors.json`.
- 자동 저장 실제 30초 주기와 입력 초점 복원은 루트 Chromium에서 통과했다. 메뉴 결과는 `artifacts/editor-menu/{root,subdir}/results.json`, 최종 루트 로그는 `artifacts/editor-menu/e2e-root.log`에 있다.
- 공통 테스트 도우미의 실제 메뉴 열기·다운로드·이름 입력 스모크도 통과했다. `artifacts/editor-menu/helper-smoke.log`.
- 전체 P3~P6 데이터·스토리지 회귀, 모바일 실기기, 스크린리더, 새 릴리스 패키지 설치는 이번 변경에서 미검증. 서버/API/엔진은 변경하지 않았다.

## 유지보수 주의

고정 RHWP 0.8.7의 파일 메뉴와 상태줄 DOM에 의존한다. 업스트림 버전 변경 시 새 메뉴 E2E를 실행해야 한다. 메뉴 계약을 찾지 못하면 저장 UI를 임의 위치에 배치하지 않고 열기 실패로 표시한다.

## 모달 제거 보완

2026-10-18 사용자 요청으로 추가했던 이름 입력·도움말·저장 상태 모달을 모두 제거했다. 이름 입력과 도움말은 파일 메뉴 안에서 펼치고, 오류는 하단 상태줄에서 줄바꿈해 표시한다. 포커스 차단·배경 덮개·추가 창을 만들지 않는다. 새 E2E에서 이름 입력과 오류 상태 클릭 후 열린 모달이 0개인지 검사한다. 로그: artifacts/editor-menu/no-modal-{root,subdir}.log.

## 저장 메뉴 누락과 캐시 키 보완

2026-10-18 사용자 화면에서 새 템플릿에 이전 JS/CSS가 섞인 것으로 보이는 상태(상단 상태문구, 파일 메뉴에 저장 항목 없음)를 확인했다. 서버의 번들은 작업 파일과 일치했으나 기존 URL에는 빌드 구분자가 없었다. 브라우저 캐시 자체를 직접 수집한 것은 아니므로 원인 단정은 하지 않는다.

`EditorController`가 호스트 JS·호스트 CSS·메뉴 CSS 각각의 SHA-256을 URL 쿼리에 붙이도록 변경했다. 템플릿의 CSS와 메뉴 CSS 주소도 같은 서버 응답에서 전달해 앱 버전이 같은 후보 빌드에서도 변경된 자산을 로드한다. 기존 Nextcloud 공통 캐시 전체를 지우지 않는다.

Docker 타입 검사·호스트 빌드와 두 설치의 PHP 구문 검사가 통과했다. 메뉴 E2E는 렌더링된 세 자산 URL의 해시를 실제 파일과 비교하고, 저장 버튼 표시·실제 저장을 검사한다. 로그는 `artifacts/editor-menu/cache-{root,subdir}.log`.

## 후속 동작 변경

사용자 요청으로 다른 이름으로 저장에만 폴더 선택 모달을 허용하고, 기존 파일의 명시적 덮어쓰기 확인을 추가했다. 최종 동작과 검증은 [저장 위치 선택 보고서](save-browser.md)를 따른다. 도움말과 상태 표시는 모달을 사용하지 않는다.
