# 검토 지적 수정 — 2026-10-19

대상: 추가 검토의 글꼴 결함과 최종 감사의 F1~F7. 기존 감사 문서·증거·원본 샘플을 보존한다.

| 항목 | 수정 |
|---|---|
| F1 이력 노출 | 자체 호스팅의 이력 메뉴·도구막대·명령·단축키를 제거하고 이력 저장소의 읽기/쓰기/메모리 폴백 진입을 차단한다. |
| F2 전자서명 | HWP bit 7을 보호 마스크에 추가하고 보호 비트 7개를 임시 사본으로 검증한다. |
| F3 복구본 누적 | 준비 실패·쓰기 전 잠금 충돌·확인된 원본 복원 후 정리한다. 파일 ID/원본 해시로 중복을 제거한다. 파일당 3개, 설치 전체 128개/256 MiB 상한과 전역 예약 잠금을 적용한다. |
| F4 서식 비교 | 본문 문단과 표 셀의 실제 문단/문자/셀 속성을 비교한다. 재배치 가능한 서식 ID는 제외한다. 커서 리스트 ID와 섹션 번호를 구분한다. 중첩 표·셀 내부 개체는 검증 범위 밖이므로 원본 저장/형식 변환을 차단한다. |
| F5 시험 증거 | 실제 재빌드 전후 소스 일치, 빌드 ID, 시험 시작 전 입력 해시, 종료 후 동일성, 결과 JSON 해시를 결합한다. 기록기·최종 패키지는 같은 빌드의 완전한 행렬만 수락한다. |
| F6 CI | NC 33~35 P7·HWP→HWPX·출력·글꼴·이력/CanvasKit 회귀와 최종 패키지 검증을 필수 워크플로에 연결한다. |
| F7 업스트림 | 선택 해시 외의 전체 추적 파일 변경과 빌드 경로의 새 파일(ignored 포함)도 거절한다. WASM 빌드에 고정 HEAD/깨끗한 입력 검사를 추가한다. |
| 글꼴 | 실제 weight/slant를 보존하고 CSS 두께 탐색 순서와 slant 우선순위로 적절한 face를 선택한다. 번들 밖 200/300/500/900 × 실제 normal/italic × 요청 normal/bold/italic/bold-italic을 CanvasKit glyph 진단으로 검사한다. |
| 추가 보완 | SFNT 이름의 레코드 수·단일 길이·총 디코딩 예산을 제한한다. 대응 소스에 SOURCE-VERSION.json을 넣어 Git 없는 재패키징에서도 소스 식별자를 유지한다. |

## 재현

Docker 의존성과 P6 환경이 준비된 상태에서 `./tools/run-reviewed-release.ps1`을 실행한다. 재빌드 → 지원 NC 설치/검사 → 브라우저 행렬 → 글꼴/이력 회귀 → 증거 대조 → 패키지 → 아카이브 대조 순서다. 타입·단위·릴리스 도구 회귀는 `tools/build-reviewed.mjs`에 포함한다.

`npm run package`는 같은 빌드의 시험 증거를 요구한다. `--provisional`은 P6 설치 시험에 필요한 **시험 전 임시 후보** 전용이다. `provisional=true`, `testedBuildId=null`로 표시하고 최종 검증기는 거절한다. 운영 배포 승인을 의미하지 않는다.

## 기존 저장소 관리

- 기존 origin 공통 IndexedDB `rhwpStudioDocHistory`는 새 Studio에서 읽거나 쓰지 않는다. 소유자를 판별할 수 없어 사용자별로 이관하지 않고 자동 삭제하지 않는다. 관리자 또는 브라우저 프로필 소유자가 필요한 자료를 보존한 뒤 사이트 저장소 관리에서 정리한다. 구버전 Studio를 함께 제공하지 않아야 한다. 호스트의 사용자별 초안·Nextcloud 서버 버전은 별도 기능이다.
- 원본 복원까지 실패한 복구본은 보존한다. 관리자는 서버 로그의 복구 식별자와 앱 데이터 `nc-rhwp-editor/recovery` 항목을 대조하고, 원본과 복구 바이트를 별도로 확보·확인한 뒤 Nextcloud의 지원되는 파일 관리 경로로 정리한다. 연령만으로 삭제하지 않는다.
- 기존 복구본도 상한에 포함한다. 이미 한도를 넘었다면 원본을 변경하지 않고 새 저장을 거절한다. 삭제 실패는 식별자를 로그에 남긴다. 사용자 파일 quota와 별도로 설치 전체에 적용한다.

## 검증

Docker Node 24.14.0, 고정 Nextcloud/Playwright 이미지에서 실행했다. 브라우저 이미지의 Node는 24.13.0이다. 기본 로그는 `artifacts/review-fixes-*.log`에 보존한다.

| 검사 | 결과 | 로그 |
|---|---|---|
| 타입/lint·실제 Studio/editor/files 재빌드 | PASS | `review-fixes-build-final.log` |
| 프런트 단위 | 47/47 PASS | 위 로그 |
| 고지·변조·누락·버전·오래된 PASS·소스/결과 변경·다른 빌드·업스트림 변경 회귀 | 6/6 PASS | 위 로그 |
| 전체 업스트림 작업 트리·선택 61개 해시 | PASS | 위 로그 |
| NC35 루트/하위 경로, NC33 루트, NC34 하위 경로의 PHP 통합·보호 비트·잠금 충돌·PHPStan | 4환경 PASS | `p7-*-php.log`, `p7-*-protection.log`, `p7-*-recovery.log`, `p7-*-phpstan.log` |
| 모달·초안·형식 변환 | NC33~35 × 두 브라우저 8조합 PASS | `review-fixes-p7-clean.log` |
| HWP→HWPX 실제 저장·재열기·재저장 | 16건 PASS | `review-fixes-conversion-final.log` |
| 모달 키보드 | 4조합 PASS | 위 로그 |
| 출력 | NC35 루트/하위 경로 × 두 브라우저 × 두 형식 8조합 PASS | `review-fixes-output-final.log` |
| 기존 글꼴 기능 | 같은 8조합 PASS | `review-fixes-fonts-final.log` |
| 파일 메뉴·저장·자동 저장·충돌·사본·읽기 전용 | 두 브라우저 PASS | `review-fixes-p7-clean.log` |
| 번들 밖 CanvasKit 실제 face/glyph 선택 | 32조합 PASS, 과도한 이름 메타데이터 거절 PASS | `review-fixes-native-final.log` |
| 인증 쿠키 소실 후 계정 변경·이력 메뉴/단축키 접근 차단 | 2계정 PASS | 위 로그 |
| 최종 재빌드와 설치한 실행 파일 | 79개 전부 동일 | `review-fixes-runtime-check.log` |
| Git 없는 준비된 대응 소스 재패키징 | PASS, 구성요소 816개·고지 누락 0 | `review-fixes-gitfree.log` |
| 시험 빌드·최종 패키지·고지·SBOM·manifest·체크섬 | PASS, 1,326개 manifest 항목·구성요소 816개·고지 누락 0 | `review-fixes-package.log` |

출력 자동 회귀의 닫기 검사는 SVG 준비 후 수행한다. 준비 중 닫기·글꼴 timeout 주입 및 실제 프린터 장치는 이번 자동 검증에 포함하지 않았다. PLAN의 기존 ‘조기 종료 복구’ 표현도 실제 시험 범위에 맞췄다.

준비 단계의 실패 로그도 보존한다. Files 화면의 Text 앱 자동 요청(412), Firefox WebDAV 401 응답 본문의 해시 비교 실패, 이전 시험 사본 누적으로 가상 스크롤 아래 행을 찾지 못한 실패를 최종 PASS로 합산하지 않았다. Files JS 실행 없이 인증 HTML에서 fixture 토큰을 읽도록 시험 준비를 정리했다. 시험이 생성한 이름 패턴의 P7 사본만 정리하고 완전한 행렬을 처음부터 다시 실행했다. 최종 글꼴 실행에서도 Firefox 하위 경로의 CSRF 412·후속 성공이 기록되어 있어 해당 환경의 간헐 세션/CSRF 거절이 해소되었다고 주장하지 않는다. 원본 샘플을 변경하지 않았다.

최종 릴리스 증거는 시험별 `.evidence.json`의 빌드 ID·입력 해시·결과 해시와 전체 runtime manifest를 통해 대조한다. P7 Docker 구성에도 Cargo 고지 수집용 읽기 전용 소스 캐시를 연결했다.
최종 후보의 고지·SBOM·manifest·체크섬 및 시험 빌드 대조 결과는 `artifacts/review-fixes-package.log`에 기록한다. 로컬 후보 생성과 검증이며 운영 배포·태그·정식 서명은 수행하지 않는다.

## 남은 범위

이전 보고서의 개발 도구 의존성 권고 갱신, Rust/WASM/C++ 전체 최신 취약점 감사, 실제 인증서 서명 문서 왕복, 물리 디스크 고갈/강제 종료, 실제 프린터/Word, NC 33/34 S3, 운영 규모 및 원격 GitHub Actions 실행은 이번 수정만으로 검증되었다고 주장하지 않는다. 고정 업스트림 개발 의존성을 임의 수정하지 않았다. 중첩 개체 저장 지원에는 별도 구현과 보존 검증이 필요하다.
