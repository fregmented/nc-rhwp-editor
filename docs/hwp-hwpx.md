# HWP→HWPX 변환 보정 및 검증

작성일: 2026-10-18. P7-03 후속 사용자 요청으로 HWP→HWPX를 핵심 기능으로 검증한다.

## 원인과 변경

변경 전 기본 HWP의 HWPX export는 손실 보고가 0건이었지만 `patternType: -1 → 0`,
`patternColor: #999999 → #000000` 차이 때문에 호스트 검사가 저장을 거절했다.
두 문서 모두 `fillType: none`이며 텍스트·글꼴·쪽 설정은 같았다.

고정 RHWP 소스 `src/document_core/helpers.rs`의 `fill_json_values()`는 HWP의
배경색 없음과 비활성 무늬를 `none`으로 반환한다. HWPX 파서는 이를 채우기 없음의
기본값으로 읽는다. `src/renderer/style_resolver.rs`의 `resolve_single_border_style()`도
이 상태를 칠하지 않는다. 따라서 이는 표시 내용 손실이 아니라 비활성 속성 표현 차이다.

`tools/document-structure.mjs`에서 **fillType이 none이고 patternType이 정수·0 이하인 경우**에만
두 비활성 무늬 값을 같은 의미로 비교한다. 원본/출력 바이트는 변경하지 않는다.
활성 배경·무늬, 글꼴·굵기·색·개체 속성은 계속 엄격하게 비교하며 손실 보고도 유지한다.
공식 SDK·WASM·고정 업스트림 소스는 변경하지 않았다.

## 검증

- Docker TypeScript lint·단위 20개 PASS. 실제 HWP→HWPX 변환과 배경 추가·활성 무늬 색/종류·글꼴·굵기·글자색·모순된 무늬 값의 차단을 검사한다. `artifacts/hwp-hwpx-unit.log`.
- 공개 HWP 8개(기본, 표, 그림, 수식, 글꼴 서식, 각주, 머리말/꼬리말, 여러 구역)의 손실 보고 0건·구조 비교·HWPX 재로드 PASS. 암호 문서는 차단한다. `artifacts/hwp-hwpx/corpus.json`.
- NC 35 루트/하위 경로·NC 33 루트·NC 34 하위 경로 × Chromium/Firefox 8개 조합에서 기본·표 문서 **총 16건 PASS**. 실제 메뉴에서 HWPX로 사본 저장 → 201/새 ID·형식 확인 → 서버 바이트의 구조 비교 → 새 HWPX 재열기 → 편집·Ctrl+S 재저장 → 변경 텍스트 확인 → HWP 원본 SHA-256 유지까지 수행했다. 외부 요청·CSP 오류·페이지 오류 0건이다.
- `tests/e2e/p7.mjs`는 기본 HWP→HWPX 저장을 필수 성공으로 변경했다. 손실 차단도 성공으로 인정하던 분기를 성공 판정에 사용하지 않는다.
- 전체 P7·P5/P6 운영 회귀를 다시 실행한 결과는 아니다. 변경된 비교 규칙과 변환 저장 경로에 해당하는 단위·공개 코퍼스·브라우저 검증을 수행했다. PHP 저장·권한·잠금 코드는 변경하지 않았다.

실제 실행 명령:

```sh
docker compose -f compose.yaml -f compose.p1.yaml run --rm node sh -c 'npm run lint && npm run test:unit && node tools/p7-conversion.mjs'
docker compose -f compose.yaml -f compose.p1.yaml run --rm node sh -c 'node tools/hwp-hwpx-corpus.mjs --private && .upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-studio.mjs && node tools/package-studio.mjs'
docker compose -f compose.yaml -f compose.p1.yaml -f compose.p7.yaml run --rm browser node tests/e2e/hwp-hwpx.mjs
docker compose -f compose.yaml -f compose.p1.yaml -f compose.p7.yaml run --rm -e P7_COMPAT=1 browser node tests/e2e/hwp-hwpx.mjs
```

재현 스크립트는 `./tools/run-hwp-hwpx.ps1`, 기존 빌드 재사용 시 `-SkipBuild`,
루트 `test_samples/` 비공개 HWP도 검사하려면 `-IncludePrivate`를 사용한다.
비공개 문서 내용·파일명은 코퍼스 로그에 기록하지 않으며 원본을 변경하지 않는다.
콜드 환경은 기존 P1/P7 고정 의존성·WASM·공개 fixture 준비가 필요하다.

## 남은 범위

루트의 비공개 HWP 2개는 기존 개체 검증에서 계속 차단됐다. 하나는 머리말/꼬리말을
포함하는 문서의 컨트롤 검증, 다른 하나는 표 `restrictInPage` 조회 차이가 남아 있다.
후자는 HWPX의 semantic common 속성과 legacy `table.attr`의 조회 차이 가능성을
확인했으나, 이번 비활성 글자 무늬 보정에 포함하지 않았다. 이 두 문서의 안전한 서버
변환 성공을 주장하지 않는다. 보호 문서·미지원 개체·실제 손실은 계속 저장을 차단한다.
한컴 외관 대조 및 모든 HWP 문서의 무손실 변환은 미검증이다.

업데이트된 후보 패키지는 P7의 실행 산출물 기록·대응 소스·manifest·체크섬 검증을 따른다.
운영 준비 상태와 P6 잔여 게이트는 유지한다.
