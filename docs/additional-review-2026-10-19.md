# 변경사항 추가 검토

작성일: 2026-10-19 (Asia/Seoul). 범위: `277c3d6..2eebbee`의 출력·로컬 글꼴 기능과 관련 시험·패키징 변경 32개 파일.
제품 코드는 수정하지 않았다. 이전 감사 문서도 보존했다.

**판정: 새 기능에서 P2 문제 1건을 재현했다. 이전 배포 보류 사유도 해소되지 않았다.**

## 신규 발견

### [P2] 불러온 ExtraLight 글꼴이 CanvasKit에서 선택되지 않고 기본 글꼴로 표시됨

- 변경 위치: `tools/studio-fonts.mjs:58`~`:59`, `:70`~`:71`.
- import 코드는 OS/2 `usWeightClass` 1~1000을 그대로 읽어 호스트 글꼴의 weight로 등록한다. 반면 고정 업스트림 `rhwp-studio/src/core/host-font-requests.ts`는 문서의 bold 여부로 400/700을 요청하고, `core/local-fonts.ts:1149`는 등록 weight와 요청 weight가 정확히 같은 face만 선택한다.
- 따라서 family 목록 선택은 성공해도 weight 200 같은 일반적인 ExtraLight face는 본문 요청 400과 일치하지 않아 CanvasKit으로 전달되지 않는다. 불러오기 성공 표시 및 브라우저 `FontFace.load()` 성공만으로 이 문제를 알 수 없다.
- 실제 재현: Docker Chromium에서 공개 ExtraLight TTF의 이름만 번들 밖의 `Audit Local ExtraLight`로 바꾼 유효 사본을 가져와 문서에 적용했다. CanvasKit 진단은 `localTypefaceCount=0`, `unregisteredFontFallbacks=1`, `resolvedFamily="CanvasKit default"`였고 글꼴 결정 trace는 `canvaskitSfntAbsent`였다.
- 대조군: 같은 glyph 데이터와 이름을 유지하고 OS/2 weight만 400으로 바꾸면 `localTypefaceCount=1`, fallback 0이며 trace가 해당 로컬 글꼴 선택과 glyph coverage를 확인했다. 화면 캡처도 각각 보존했다.
- 영향: 사용자가 선택한 글꼴과 화면·CanvasKit 출력의 글꼴이 달라질 수 있다. 문서에 기록된 family 이름이나 저장 성공 여부와 실제 표시 일치가 별개다. 원본 데이터 손상을 입증한 문제는 아니다.
- 수정 방향: 호스트 글꼴 공급자와 렌더러 요청 사이에 문서 표현에 맞는 face 선택 정책을 둔다. 가능한 실제 weight/slant 중 적절한 face를 선택하고, 렌더링할 수 없는 글꼴은 성공으로만 표시하지 않는다. Regular뿐 아니라 Light/Medium/Black 계열과 Bold/Italic 조합을 별도로 검증한다. 실제 weight를 무조건 400으로 덮는 방법은 진짜 두께 정보를 잃으므로 피한다.
- 재현 범위: `/studio?chrome=embed&renderer=canvaskit`의 명시적 CanvasKit 모드. renderer 옵션을 생략한 대조 실행의 기본 렌더러는 **Canvas2D**였다. 기본 경로에서 같은 fallback 장애를 입증한 것은 아니며, 모든 브라우저·렌더러 조합에 같은 증상이 있다고 일반화하지 않는다.
- 테스트 공백: 기존 `tests/e2e/p7-fonts.mjs`는 기본 번들에 있는 NotoSansKR/SourceHanSerifK 계열과 DOM `document.fonts.check()`·저장된 family 이름 위주다. 이 검사는 CanvasKit이 신규 face의 실제 바이트를 선택했음을 보장하지 않는다. 번들 밖 글꼴과 렌더러 진단의 대조 검사를 추가해야 한다.

증거: `artifacts/additional-review-2026-10-19/font-render-results.json`, `font-render-default-results.json`, `font-render-probe.mjs`, `font-fixtures.mjs`, `font-fixture-metadata.json` 및 두께별 PNG. 공개 입력 원본은 변경하지 않았다.

## 기존 발견의 상태

이전 보고서의 결함을 이번 신규 발견에 다시 합산하지 않았다. 아래 항목은 해당 구현의 diff가 없거나 기존 방식을 유지하므로 미해소 상태다. 이전 재현 전체를 이번에 다시 실행한 것으로 표시하지 않는다.

| 이전 항목 | 추가 검토 결과 |
|---|---|
| F1 계정 간 문서 이력 노출 | Studio 패치는 계속 autosave만 제한하며 내장 이력 격리는 추가되지 않음 |
| F2 HWP 전자서명 bit 7 | `DocumentFormat.php` 변경 없음 |
| F3 실패 저장의 quota 밖 복구본 누적 | `DocumentService.php` 변경 없음 |
| F4 문단·표 셀 서식 비교 누락 | `document-structure.mjs` 변경 없음 |
| F5 시험 결과와 빌드 해시 결합 부족 | 신규 output/fonts recorder도 기존 PASS 결과 확인 후 현재 파일의 해시를 기록 |
| F6 P7/지원 버전 CI 누락 | CI 변경 없음 |
| F7 업스트림 전체 빌드 입력 검증 부족 | 업스트림 검증·fetch·WASM 빌드 방식 변경 없음 |

상세 조건과 한계는 `docs/final-deployment-audit-2026-10-18.md`를 따른다. 특히 이전 이력 노출은 정상 로그아웃과 인증 쿠키 소실 조건을 구분해야 한다.

## 이번 실행 결과

Docker Node 24.14.0, Nextcloud 35/PHP 8.5.10 및 고정 Playwright 1.58.2 이미지로 검사했다. 루트와 `/nextcloud`의 시험용 사본만 수정했고 공개 원본 샘플은 보존했다.

| 검사 | 결과 | 증거 |
|---|---|---|
| TypeScript 타입 기반 lint/strict build | PASS | `static.log` |
| 프런트 단위 | 20/20 PASS | `static.log` |
| 고지 정상·변조·누락·버전 회귀 | 4/4 PASS | `static.log` |
| 선택 업스트림 입력 SHA-256 | 61개 PASS | `static.log` |
| PHP 문법·PHPStan level 5 | PASS | `php-static.log` |
| 새 출력 E2E | 루트/하위 경로 × Chromium/Firefox × HWP/HWPX 8조합 PASS | `output-e2e.log`, `output-results.json` |
| 글꼴의 실제 CanvasKit face 선택 | weight 200 실패, 400 대조군 성공 | `font-render-results.json` |
| 후보 패키지·고지·SBOM·manifest·checksum | PASS | `package.log` |
| 현재 파일과 아카이브 대조 | 런타임 79개·신규 대응 소스 등 10개 일치 | `release-artifact-check.json` |

증거 경로의 기준 디렉터리는 `artifacts/additional-review-2026-10-19/`다. 후보를 재생성하거나 배포하지 않았다. 검사한 후보 SHA-256은 `71b44c1765769faf6cfa59fba5ddded593c1cdc406f9500d6d57267a42ce3f1e`다. package metadata의 `sourceCommit=277c3d6`, `sourceDirty=true`는 커밋 전 생성 상태이며 이번 실제 파일 해시 일치와 구분한다.

주요 실행 명령:

```powershell
docker compose run --rm node sh -c 'npm run lint && npm run test:unit && npm run verify:upstream && node --test tests/release/notices.test.mjs'
docker compose exec -T -u www-data nextcloud php /tmp/phpstan.phar analyse -c /p0-tools/p6/phpstan.neon --no-progress
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/p7-output.mjs
docker compose run --rm node node tools/p7-verify-package.mjs artifacts/p7-fonts-tested-runtime-manifest.sha256
docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node artifacts/additional-review-2026-10-19/font-render-probe.mjs
```

## 검토 한계와 참고 사항

- 새 `/print`는 로그인 세션이 필요한 GET 셸이며 `no-store`·`nosniff`·CSP를 유지한다. `blob:` 허용은 Studio/인쇄 글꼴에 추가된다. 이번에 신규 인증 우회나 확정된 XSS는 발견하지 않았다.
- 출력 E2E의 `window.print` 대체는 보고서에 명시되어 있고 Chromium은 실제 PDF 바이트도 생성한다. 실제 프린터 장치와 OS PDF 저장 대화상자는 검증하지 않았다.
- `PLAN.md`의 조기 종료 복구 PASS와 달리 committed 출력 E2E의 `popup.close()`는 SVG 준비 후 수행한다. 준비 중 닫기·글꼴 timeout의 제품 실패를 발견한 것은 아니지만, 자동 회귀의 보장 범위는 더 좁다.
- SFNT 이름 파서는 입력 파일 크기 외에 이름 레코드별/총 디코딩 예산이 없다. 작은 35KB 합성 사본으로 4Mi UTF-16 문자 규모의 작업을 확인했지만 약 39.5ms였고 크래시·지속적 무응답은 재현하지 않았다. 별도 보안 결함으로 집계하지 않고 자원 제한 보강 대상으로만 남긴다.
- 이번 변경에 의존성 lockfile 변경은 없어 npm 감사 전체를 재조회하지 않았다. 이전 날짜의 npm 결과를 이번 최신 권고 조회 결과로 간주하지 않는다. Rust/WASM/C++ 전체 최신 CVE·파서 fuzzing, 실제 Word 렌더링, NC 33/34·S3에서 새 기능 실행, 운영 장애·대용량 시험은 미검증이다.

이번 추가 검토는 변경 기능에 대한 검토이며 기존 운영 배포 게이트 완료를 의미하지 않는다.
