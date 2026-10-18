# 다른 이름으로 저장: 폴더 선택과 덮어쓰기 확인

2026-10-18 사용자 요청에 따라 파일 브라우저를 **다른 이름으로 저장에서만 모달로** 표시한다. 기존 파일은 같은 모달 안에서 덮어쓰기 확인을 받은 뒤 저장한다. 도움말과 저장 상태는 모달을 만들지 않는다.

## 동작

- RHWP `파일 → 다른 이름으로 저장`에서 원본 폴더를 먼저 보여 준다. 내 파일, 상위·하위 폴더, 현재 폴더 검색, 100개 단위 페이지를 지원한다.
- 폴더 생성/파일 업로드/삭제 기능은 포함하지 않는다. 파일을 누르면 이름만 선택한다.
- 최초 구현은 선택한 폴더에 같은 형식으로 저장했다. P7에서는 안전성 검사를 통과하는 HWP/HWPX 형식 선택을 추가했다. 저장 성공 후 편집 대상 ID·주소·이름을 새 대상으로 전환한다. [P7 검증 범위](P7-report.md)를 따른다.
- 같은 이름의 파일은 서버에서 메타데이터를 확인한 후 경로와 덮어쓰기 질문을 표시한다. 확인 전에는 문서 업로드를 하지 않는다. 취소하면 기존 파일과 편집 내용을 유지한다.
- 확인된 파일 ID와 ETag를 전송하며, 대상이 이동·변경·교체·삭제되거나 권한이 회수되면 저장하지 않는다. 재확인 없이 자동 덮어쓰지 않는다.
- 저장 모달이 열려 있는 동안 일반 Ctrl+S와 자동 저장을 막아 원본에 저장하지 않는다. 폴더 요청 실패 시 저장을 비활성화하며 재시도할 수 있다.

## 구현

- `FolderService`는 로그인 사용자의 `IRootFolder::getUserFolder()` 내부에서 읽을 수 있는 유일한 폴더를 ID로 찾는다. 내부 저장소 경로나 타인 폴더를 응답하지 않는다. 쓰기 권한은 서버에서 재검사한다.
- 폴더 목록 GET `/api/folders?fileId=...&folderId=...&search=...&offset=...`.
- 저장 대상 확인 GET `/api/files/{fileId}/target?name=...&folderId=...`.
- 신규 생성 PUT `/api/files/{fileId}/copy`는 `If-None-Match: *`를 요구한다. 확인한 덮어쓰기는 `If-Match`와 `overwriteId`를 요구한다. 두 조건을 동시에 받지 않는다.
- 신규 생성은 기존 생성 잠금·pre-write 검증을 유지한다. 덮어쓰기는 기존 `DocumentService::write()`의 서버 잠금·revision 검증·복구본·실패 복원 경로를 재사용하며, 대상 경로도 잠금 안에서 검사한다.
- `SaveAsBrowser`는 같은 iframe의 네이티브 dialog를 사용한다. 새 창이나 중첩 모달을 만들지 않는다. 입력 변경·폴더 이동 시 이전 덮어쓰기 확인을 무효화한다. 목록은 textContent로 렌더링한다.

## Docker 검증

고정 Nextcloud 35.0.0-apache, Node 24.14.0-bookworm, Playwright 1.58.2-noble 이미지. digest는 Compose 파일 참조.

```sh
docker compose -f compose.yaml -f compose.p1.yaml run --rm node sh -c 'npm run lint && npm run test:unit && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-editor.mjs'
docker compose -f compose.yaml -f compose.p1.yaml exec -T -u www-data nextcloud php /p0-tests/save-browser.php
docker compose -f compose.yaml -f compose.p1.yaml exec -T -u www-data nextcloud-subdir php /p0-tests/save-browser.php
docker compose -f compose.yaml -f compose.p1.yaml exec -T -u www-data nextcloud php /p0-tests/p5-copy.php
docker compose -f compose.yaml -f compose.p1.yaml exec -T -u www-data nextcloud php /tmp/phpstan.phar analyse -c /p0-tools/p6/phpstan.neon --no-progress
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/save-browser.mjs
docker compose -f compose.yaml -f compose.p1.yaml run --rm -e EDITOR_TEST_BASE=https://nextcloud-subdir/nextcloud browser node tests/e2e/save-browser.mjs
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/editor-menu.mjs
```

타입 검사·단위 13개·번들 빌드·PHP 구문·PHPStan 통과. PHP 양쪽 설치에서 폴더 목록/검색/페이지, 타인 폴더·잘못된 ID·경로 순회·미로그인 거절, 선택한 폴더 저장, 확인된 ID/ETag 덮어쓰기, 확인 뒤 변경/교체된 대상 보존, 읽기 전용 원본을 내 폴더에 저장하기를 통과했다. 기존 사본 생성 core 잠금 경합·보호 문서 검증도 통과했다.

브라우저 검증은 루트·하위 경로 × Chromium·Firefox 4개 조합에서 통과했다. 모달/폴더 이동/검색/위치 선택, 확인 전 업로드 없음, 취소 시 기존 파일 보존, 확인 후 변경 충돌, 승인 후 대상 전환, 새 사본 저장, 목록 실패 복구와 Escape를 검사한다. 생성한 테스트 폴더에서만 쓰기·덮어쓰기·정리를 하며 `test_samples/` 원본은 변경하지 않는다.

로그: `artifacts/save-browser-{checks,php,php-subdir,phpstan,copy-regression,root,subdir,menu-regression}.log`. 결과·화면: `artifacts/save-browser/{root,subdir}/`.

전체 P3~P6 스토리지·코퍼스 회귀, 모바일 실기기·스크린리더, 설치 패키지 재검증은 이번 변경에서 미검증이다. 기존 같은 버전의 개발 앱에 라우트를 추가할 때는 웹 라우트 캐시 갱신이 필요해 테스트 컨테이너를 재시작했다. PHP 테스트의 사용자 전환은 Nextcloud 파일시스템 세션도 전환한다.

기존 파일 메뉴 회귀(Chromium·Firefox)의 일반 저장·다운로드·Ctrl+S·자동 저장 초점 복원·권한 UI도 통과했다. 화면 캡처로 저장 모달의 중앙 배치와 모달 내부 덮어쓰기 확인 표시를 확인했다.

## 로딩 중 저장 모달 깜빡임 수정

2026-10-18. 호스트 JS 로드를 지연시킨 실제 Nextcloud 페이지에서 닫힌 저장 dialog가 `open: false`인데 `display: block`과 화면 영역(264×339)을 갖는 것을 재현했다. Nextcloud 호스트 CSS가 닫힌 네이티브 dialog도 표시하는 경우였다.

저장 모달 마크업을 비활성 `<template>` 안에 두고, 편집기 준비 후 동일 객체를 iframe에 옮기도록 변경했다. 초기 화면 DOM에는 모달 요소가 없으며, 명시적으로 저장 모달을 열기 전까지 `hidden`을 유지한다. 닫힌 dialog에는 `display: none !important`도 적용해 CSS 로딩 순서에 따른 노출을 막는다. 도움말·저장 상태 동작은 변경하지 않는다.

Docker 타입 검사·호스트 번들 빌드·양쪽 설치 템플릿 PHP 구문 검사를 통과했다. `tests/e2e/startup.mjs`는 호스트 JS 응답을 보류한 상태에서 초기 문서에 저장 모달이 없음을 확인하고, 로드 완료 후에도 닫혀 있다가 저장 메뉴를 누를 때만 열리는지, 입력·오류 표시·취소가 유지되는지 검사한다.

```sh
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/startup.mjs
docker compose -f compose.yaml -f compose.p1.yaml run --rm -e EDITOR_TEST_BASE=https://nextcloud-subdir/nextcloud browser node tests/e2e/startup.mjs
```

로그: `artifacts/startup-{checks,root,subdir}.log`. 결과·화면: `artifacts/startup/{root,subdir}/`. 전체 저장·스토리지 회귀는 이 UI 초기화 수정에서 재실행하지 않았다.
