# P7-01~05 구현·검증 보고서

작성일: 2026-10-18. 기존 작업 트리의 파일 메뉴·저장 위치 선택 변경을 유지하며 확장했다.
커밋은 생성하지 않았다. P6의 운영 배포 잔여 게이트는 유지한다.

## 변경점

- P7-01: `src/editor-modal.ts`의 대형 native dialog가 기존 `/editor/{fileId}` 셸을 재사용한다. 로딩·인증 오류 화면도 닫을 수 있다. 편집 중 종료는 셸의 미저장 확인을 거치고 저장 중 종료는 거절한다. 종료 메시지는 실제 자식 window와 동일 오리진을 확인한다.
- P7-02: 자동 저장과 별도로 사용자가 켠 경우에만 30초마다 안전성 검사 후 IndexedDB 초안을 남긴다. 설치 경로·사용자·파일 ID·창별 ID로 구분한다. 파일별 최근 10개, 7일 보관; 만료 정리는 같은 사용자 저장소를 조회할 때 수행한다. 복구·선택 삭제와 서버 저장 성공 후 사용한 초안 삭제를 제공한다. 복구 시 이전 ETag를 유지하고 자동 저장을 끈다. 원본이 변경되면 서버가 stale 저장을 거절한다. 다른 창의 초안은 임의 삭제하지 않는다.
- P7-03: 저장 위치 선택기에 HWP/HWPX 형식을 추가한다. 실제 출력은 선택한 파일 확장자로 결정하고 서버도 대상 형식의 바이트를 검증한다. 새로운 ID로 저장한 뒤 현재 저장 대상을 전환한다. 기존 파일 교체에는 대상 ID·ETag 확인이 계속 필요하다.
- P7-04: NC 33/34 공식 이미지를 독립 볼륨에 설치하고 각 서버의 실제 PHP/OCP 선언으로 PHPStan과 저장 통합 시험을 수행한다. NC 34는 `/nextcloud` 하위 경로를 사용한다. `compose.p7.yaml`에 amd64 manifest digest를 고정한다.
- P7-05: 공식 `IFileAction.default`/`DefaultType.DEFAULT`로 파일명 기본 열기를 모달에 연결한다. 기존 새 창 액션도 유지한다. READ 권한·단일 HWP/HWPX·안전한 파일 ID 조건을 두 액션이 공유한다. native dialog의 포커스 격리, 이름, 닫기 버튼과 종료 시 Files 행의 포커스 복원을 검증한다. 다른 앱도 기본 동작을 등록하면 Nextcloud의 정렬 정책에 따른다.

## 실행 환경·근거

| 환경 | 이미지·실행 서버 | 경로 |
|---|---|---|
| NC 35 | `35.0.0-apache`, `35.0.0.10`, PHP 8.5.10 | 루트·`/nextcloud` |
| NC 33 | `33.0.0-apache`, `33.0.0.16`, PHP 8.4.19 | 루트 |
| NC 34 | `34.0.0-apache`, `34.0.0.12`, PHP 8.4.22 | `/nextcloud` |

기존 `@nextcloud/files` 4.0.0의 실제 선언과 [공식 호환성 표](https://nextcloud-libraries.github.io/nextcloud-files/)에서 NC 33+ 범위를 확인했다. 라이브러리 지원만으로 앱 지원을 선언하지 않고 실제 서버·브라우저 시험을 별도로 수행했다.

빌드·검증은 모두 Docker에서 수행했다. 샘플은 `test_samples/public/` 원본을 읽어서 NC 시험 폴더에 복사하고 원본 파일을 수정하지 않는다.

```powershell
./tools/run-p7.ps1
# 이미 Studio와 앱 번들을 빌드한 환경
./tools/run-p7.ps1 -SkipBuild
```

초기 실행에 `tools/run-p1.ps1`의 고정 업스트림·WASM·폰트 및 `tools/p6/fetch-tools.mjs`의 PHPStan 준비가 필요하다. 새 인스턴스의 첫 실행 안내 앱은 시험 환경에서만 비활성화한다. 독립 볼륨은 자동 삭제하지 않는다.

## 결과

- Docker TypeScript lint/typecheck·기존 단위 13개·Studio/호스트/Files 빌드: PASS. `artifacts/p7-build.log`, `artifacts/p7-final-build.log`.
- NC 33/34/35 루트·NC 35 하위 경로의 PHPStan level 5: PASS. `artifacts/p7-*-phpstan.log`.
- 4개 서버 환경에서 양방향 형식 바이트·원본 유지·형식 불일치 신규 생성/덮어쓰기 차단: PASS. `artifacts/p7-*-php.log`.
- 저장 위치·권한·확인한 덮어쓰기·대상 변경/교체·동명이름·목록 페이지 서버 시험: PASS. `artifacts/p7-*-save-browser.log`.
- 최종 P7 브라우저 매트릭스: 4개 서버/경로 × Chromium·Firefox **8개 조합 PASS**. `artifacts/p7/results.json`, `artifacts/p7/results-compat.json`, `artifacts/p7-e2e.log`, `artifacts/p7-compat-e2e.log`. 모달·종료 취소·포커스 복원·메시지 검증·파일/사용자별 초안 구분·만료·복구·저장 후 삭제·변환·원본 보존·미인증·CSRF·stale ETag·no-store/nosniff·외부 요청/CSP 오류 0을 확인했다.
- 기존 초기 노출 회귀와 파일 메뉴 회귀: Chromium·Firefox PASS. `artifacts/p7-startup.log`, `artifacts/p7-editor-menu.log`.
- `crypto.randomUUID`가 없는 경우의 대체 경로를 실제 두 브라우저에서 메뉴·저장·자동 저장·충돌·사본·읽기 전용 시나리오로 검증: PASS. `artifacts/p7-uuid-fallback.log`.
- 저장 위치 브라우저 회귀: Chromium·Firefox PASS. 폴더 탐색/검색·생성·덮어쓰기 취소/확인·대상 변경 충돌·원본 유지·실패 후 재조회. `artifacts/p7-save-browser.log`.
- 별도 키보드 탐색: NC 35 루트·하위 경로 × Chromium·Firefox 4개 조합 PASS. 실제 Tab·Esc·Enter와 로딩 중 닫기를 검증했다. Files 전역 키 처리 때문에 native `cancel`만으로는 Esc 종료가 누락되어, 모달 외곽의 Esc를 window capture에서 명시적으로 처리했다. Studio iframe 내부 Esc는 기존 동작을 유지한다. `artifacts/p7-keyboard.log`, `artifacts/p7/keyboard.json`.
- 배포 고지의 정상/변조/누락/버전 변경 회귀 4개 PASS. `artifacts/p7-release-notices.log`. `git diff --check` PASS.

## 산출물

`artifacts/nc-rhwp-editor-0.0.1-candidate.tar.gz`와 `.sha256`를 갱신한다. 패키지는
P7 코드·문서·독립 호환성 Compose·재현 스크립트를 포함한다. 운영 후보 상태를 유지하며
정식 태그·서명·외부 배포는 수행하지 않는다. 최종 생성·검증 명령은 아래와 같다.

```sh
docker compose -f compose.yaml -f compose.p1.yaml -f compose.p6.yaml run --rm node sh -c 'node tools/p7-record-runtime.mjs && npm run package && node tools/p7-verify-package.mjs'
```

검증기는 패키지의 실행 JS·PHP·템플릿이 실제 시험한 최종 파일과 같은지 확인하고,
P7 대응 소스 포함, 전체 manifest·체크섬·고지·SBOM을 함께 검사한다. 로그는
`artifacts/p7-package.log`, `artifacts/p7-package-verify.log`에 남긴다.
P6 고지 전용 검증기는 과거 실행 파일의 불변성을 검사하므로 최초 재사용 시 의도한 P7 코드
변경을 거절했다. 과거 P6 기준 파일을 보존하고, P7의 기능 8개·키보드 4개 시험 완료 후
별도로 기록한 `artifacts/p7-tested-runtime-manifest.sha256`를 명시적으로 지정한다.
기존 P6 실행의 기본 기준은 변경하지 않는다.

## 변환 지원의 한계

최초 P7 검증의 공개 기본 샘플은 **HWPX→HWP PASS**, **HWP→HWPX BLOCKED**였다.
후속 사용자 요청으로 차이를 추적한 결과, 채우기 없는 글자의 비활성 무늬 기본값 차이를
손실로 오판한 것이었다. 의미 비교를 보정한 현재 기본 샘플은 **양방향 PASS**이며,
공개 HWP 8개·8개 브라우저 환경의 실제 HWP→HWPX 저장·재열기·재저장 16건을 검증했다.
[후속 변환 보고서](hwp-hwpx.md)의 통과/잔여 차단 범위를 따른다. HTTP 서버의 양방향
바이트 검사만으로 모든 문서의 무손실 변환을 주장하지 않는다.

초안도 `exportSafe()`를 통과한 문서만 보관한다. 브라우저 용량 부족·비공개 모드·저장소 차단·안전성 검사 실패 시 초안 보관을 중지하고 사용자에게 안내한다. 로컬 초안은 서버 백업이 아니며, 같은 브라우저 프로필의 디스크에 남으므로 공용 컴퓨터에서는 기능을 끄고 남은 초안을 삭제한다. 브라우저 데이터를 삭제하면 초안도 사라진다.

기존 파일의 손실 정책, 세션·CSRF·권한 재검사, 원본 형식의 조건부 저장, 잠금·복구본과 `notifySaved()` 순서를 유지한다. 문서 바이트를 외부로 전송하지 않는다. NC 33/34의 실행 시험은 로컬 스토리지이며 S3 조합은 미검증이다. P6의 다중 NC/Redis·AWS/MinIO·물리 장애·대용량 측정과 한컴 외관 대조는 이번 검증 범위에 포함하지 않는다. P7-06은 수행하지 않았다.

2026-10-18 후속 요청의 P7-06~08 구현과 출력 시험은 [출력 기능 보고서](P7-output-report.md)를 따른다.
위의 ‘P7-06 미수행’은 최초 P7-01~05 작업 당시의 범위다.
