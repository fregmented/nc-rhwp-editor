# P2 파일 API 검증 보고서

단계: **P2-01~P2-11 / 로컬 스토리지 NC 35 게이트 PASS**

검증일: 2026-10-17 (Asia/Seoul)

기준 커밋: `050a24fd5ef8adc3d9b130de8fccc441ac631785` 이후의 P2 구현 변경.
이 보고서는 해당 P2 구현 커밋에 함께 포함한다.

## 변경 파일

- `lib/Controller/FileController.php`, `appinfo/routes.php`: meta/content GET과 raw PUT,
  일반 사용자 DI, 앱 오류 code, no-store/nosniff 및 안전한 바이너리 응답.
- `lib/Service/DocumentService.php`, `ApiException.php`: 세션·사용자 가시 파일·ACL 검사,
  opaque strong ETag, 크기 제한, NC provider 저장 직렬화, NC 이벤트 내 재검증,
  저장/복구본 SHA-256 검사, 실패 복원 및 영속 복구본 유지.
- `lib/Service/DocumentFormat.php`: 제한된 CFB/FileHeader와 ZIP/XML 컨테이너 식별,
  보호 문서 저장 차단. HWP 문서 레코드·레이아웃 파싱은 구현하지 않는다.
- `tests/php/p2*.php`, `tests/e2e/p2.mjs`: 실제 NC 서비스/독립 프로세스,
  실패 주입, 세션 브라우저 API·공유 회수·이동·삭제 검사.
- `tools/run-p2.ps1`, `.github/workflows/p0.yml`: Docker 재현 및 CI 단계.
- `appinfo/info.xml`, `README.md`, `docs/api-contracts.md`, `PLAN.md`: 구현 범위와 계약 갱신.

`Application.php`의 기존 AppFramework 자동 DI를 그대로 사용하며 외부 Composer 의존성은 추가하지 않는다.
SDK/Studio/WASM 버전과 P1 자산은 변경하지 않는다. 기존 PoC에는 아직 NC 저장 버튼이 없다(P3).

## 개발·검증 근거

P0/P1과 같은 digest 고정 Compose 이미지를 사용한다.
NC `35.0.0-apache` / 서버 `35.0.0.10` / PHP `8.5.10`, SQLite+로컬 파일 스토리지다.
브라우저는 Playwright `1.58.2` 이미지의 Chromium `145.0.7632.6`, Firefox `146.0`이다.
두 NC 인스턴스는 독립 데이터 볼륨이며 루트와 `/nextcloud` 설치를 각각 시험한다.

설치된 NC 공개 인터페이스와 구현의 실제 잠금·이벤트 순서를 읽고 확인했다.
구현은 OCP API만 사용한다. 구체적인 소스 위치·예외 전달 계약은
[API 계약](api-contracts.md#p2-저장-잠금과-이벤트-근거)에 기록했다.

전역 file ID별 앱 exclusive 키는 서로 다른 사용자/워커의 RHWP 저장을 직렬화한다.
NC 자체 shared 잠금 안에서 발생하는 `BeforeNodeWrittenEvent`에서 ETag·ACL을 재검사한다.
따라서 앱 키를 사용하지 않는 외부 Node 쓰기도 검사 중에는 exclusive 잠금을 얻지 못한다.
기존에 시도한 outer shared 잠금 중첩은 NC exclusive 승격과 충돌하여 폐기했다.

NC legacy hook은 일반 예외를 삼키므로 `ApiException`은 공개 `HintException`을 상속한다.
검증 실패가 실제 쓰기를 중단함을 HTTP stale/잘못된 형식 테스트의 원본 해시로 확인한다.
post-write 시 shared 잠금 안에서 저장 바이트와 새 ETag를 확인하고 응답한다.

## 실행 명령과 실제 결과

주요 검증은 모두 Docker에서 실행했다. 호스트에서는 PowerShell 실행 조율과 Git diff 검사만 수행했다.

| 명령 | 결과 | 증거 |
|---|---|---|
| `./tools/run-p2.ps1 -SkipP1` | 전체 절차 종료 코드 0 | `artifacts/p2-*.log` |
| 각 NC의 `sh /p0-tools/install-p1.sh` | PHP 문법·앱 설치 PASS | `p2-nextcloud-install.log`, `p2-nextcloud-subdir-install.log` |
| 각 NC의 `php /p0-tests/p2.php setup` | 공개 샘플 복사·A/B 공유 준비 PASS | `p2-*-setup.log` |
| 각 NC의 `php /p0-tests/p2-check.php` | 서비스·별도 프로세스 잠금·실패 복원 PASS | `p2-*-php.log` |
| Docker `find /p0-tests -name '*.php' -exec php -l {} \;` | 테스트 PHP 문법 PASS | `p2-test-lint.log` |
| `docker compose -f compose.yaml -f compose.p1.yaml run --rm browser node tests/e2e/p2.mjs` | 4개 조합 PASS | `p2-e2e.log`, `p2/normal.json` |
| 각 NC의 `php /p0-tests/p2.php verify` | NC versions 파일 생성 PASS | `p2-*-versions.log` |
| 각 NC의 `php /p0-tests/p2.php mutate` 후 browser `node tests/e2e/p2.mjs mutated` | 4개 조합 PASS | `p2-*-mutate.log`, `p2-mutated.log`, `p2/mutated.json` |
| `git diff --check` | PASS | Git 출력 |

전체 HTTP 재현 후 복구본 읽기 해시·복원 잠금 인계와 악성 ZIP 검사를 보강하고,
최종 소스를 두 NC에 재설치해 PHP 서비스 검사(각 17개 PASS)를 다시 실행했다.

첫 HTTP 실행에서 APCu의 이전 라우트 캐시로 빈 404를 받았다. 시험 서버 재시작을 재현 절차에 추가했다.
CSRF 실패는 NC 35 middleware의 실제 응답인 **412/message**에 맞춰 시험하며,
앱 ETag 충돌의 **412/code=revision_conflict**와 구별한다.
잠금 중첩 실패와 저장 실패 복원은 수정 후 재검증했다.

전체 `run-p2.ps1`의 P1 재빌드를 포함하는 깨끗한 환경 경로와 원격 GitHub CI는 **NOT RUN**이다.
기존 P1 환경에서 `-SkipP1` 전체 경로를 실행했다. 이번 변경은 PHP API·테스트/문서이므로
P1 Studio 빌드·편집 UI E2E 및 변경하지 않은 TypeScript 검사는 다시 실행하지 않았다.

## 수용 결과

| 검사 | 실제 결과 |
|---|---|
| Chromium/Firefox × 루트/하위 경로 | 모두 PASS |
| 미로그인·로그아웃 API | 401, 문서 바이트 미전달 |
| CSRF 없음/잘못된 값 (meta GET/content GET/PUT) | 모두 NC 412, 쓰기 전 원본 보존 |
| B가 A의 미공유 fileId·폴더 조회 | 404 |
| B의 읽기 공유 문서 | 읽기 가능·canUpdate=false·PUT 403 |
| B의 수정 공유 HWPX 및 A의 HWP | 실제 편집 bytes PUT·다운로드·RHWP 재로드 텍스트 PASS |
| If-Match 누락/이전 토큰/weak/목록/wildcard | 428/412, 원본 보존 |
| 다른 포맷·잘못된 바이트·빈 바이트 | 422, 원본 보존 |
| 확장자 미지원·보호 문서 | 415 또는 canUpdate=false/PUT 422 |
| 16 MiB + 1 바이트 업로드 | 413 |
| A/B 동시 PUT | 각 조합에서 정확히 200 하나·423 하나, 승자 바이트 일치 |
| 경쟁 저장 후 이전 ETag로 재시도 | 412, 승자 바이트 보존 |
| 사전 검증 이벤트 중 별도 PHP Node writer | 실제 storage 잠금으로 차단 |
| 실제 쓰기 후 오류 주입 | 성공 응답 없음·원본 SHA-256 복원·관리자 복구본 유지 |
| 저장 후 파일 캐시·이벤트·versions | 새 ETag/크기·공개 write 이벤트·versions 파일 확인 |
| 공유 회수·삭제 이후 meta/content GET/PUT | 모두 404 |
| 이동 후 같은 fileId | 새 파일명 조회 가능 |
| 공개 fixture 원본 | SHA-256 보존, 사용자 제공 로컬 샘플은 읽지 않음 |

별도 PHP 프로세스의 Node writer는 RHWP 앱 키를 사용하지 않으므로 핵심 스토리지 잠금 범위도 검사한다.
실제 WebDAV 클라이언트와의 동시 저장은 별도 NOT RUN이며 같은 NC lock 계약을 적용한다.
ZIP 경로 순회·DTD·잘못된 mimetype·서명 컨테이너도 PHP 형식 검사로 확인한다.

## 권한 위협 모델과 데이터 보존

| 위협 | 통제 | 검증/제약 |
|---|---|---|
| IDOR·다른 사용자의 fileId | 현재 세션의 UserFolder->getById만 사용, File/read/path 검사 | A/B 미공유·폴더·회수·삭제 검사 |
| 공유 경로별 권한 차이 | 여러 가시 경로는 임의 선택 없이 404 | 보수적 정책, 실제 다중 마운트 시험은 NOT RUN |
| 쓰기 권한 클라이언트 위조 | 매 PUT 및 pre-write 이벤트에서 서버 ACL 재검사 | 읽기 전용 PUT 거절 |
| CSRF·세션 종료 | 보안 속성 기본값 유지, GET에도 토큰 필요 | 실제 브라우저 세션 검사 |
| stale/경쟁 저장·외부 writer | 전역 앱 잠금 + NC shared 내 ETag 검사 + NC exclusive 쓰기 | 다른 사용자·프로세스에서 확인 |
| 스트리밍/크기·압축 공격 | bounded disk staging, PHP 가용 메모리, ZIP 항목/팽창/XML 제한 | API 상한 및 악성 ZIP 검사, 스트레스 시험 NOT RUN |
| 잘못된 포맷·보호 설정 소실 | 서버 이름/MIME/컨테이너, HWP 보안 플래그·HWPX 서명·NC 암호화 차단 | 합성 플래그·서명 검사, 실제 암호화 스토리지는 NOT RUN |
| 부분 쓰기·후처리 실패 | 쓰기 전 SHA-256 확인한 AppData 복구본, 실패 시 복원·복원 해시 검사 | 후처리 실패 주입 PASS, 물리 장애/프로세스 kill은 NOT RUN |
| 정보 노출·문서 로그 | 일반 오류 메시지, 문서 bytes 로그 금지, AppData 외부 직접 경로 없음 | 로그는 유형/복구 ID만 앱에서 기록 |

AppData 복구본은 정상 성공 시 삭제한다. 오류·강제 종료·삭제 실패 시 남을 수 있다.
관리자는 `appdata_<instanceid>/rhwp/recovery/{fileId}-{random}`의 복구본을
Nextcloud 관리 절차로 보존·확인·복원해야 한다. 자동 삭제·관리자 복구 UI는 범위에 포함하지 않았다.
저장 공간 고갈로 복원까지 불가능하면 `save_failed_recovery_retained`로 알리므로
이 상태에서 원본이 온전하다고 주장하지 않는다. 복구본을 확인하기 전 재시도 덮어쓰기를 피해야 한다.

## 남은 위험·다음 작업

- 무손실 문서 왕복, 복잡한 개체, 암호화/서명/배포용 문서의 보존은 P5 게이트다.
  현재 형식 검사는 콘텐츠 손실 보고를 대체하지 않는다. HWP3·확장 DIFAT 등은 보수적으로 거절한다.
- 기본 16 MiB는 서버 메모리 방어선이며 최종 브라우저/WASM 지원 크기를 확정한 것이 아니다.
- 분산 NC+공유 DB/Redis, Primary S3/외부 저장소, 실제 quota/디스크 고갈·프로세스 강제 종료,
  잠금 TTL 초과, 실제 사용자 알림 화면의 표시까지는 NOT RUN이다(P6/P4).
- NC 공개 이벤트의 위치·예외 전달 순서는 35.0.0.10에서 검증했다. NC 업데이트마다 회귀 게이트를 유지한다.
- 다음 작업: **P3 RHWP↔NC 열기·수동 저장 연결**, 서버 성공·ETag 확인 후에만 `notifySaved()` 호출.

테스트 판정: **PASS (명시한 로컬 NC 35 API 범위)**. 미검증 운영/문서 범위는 위와 같다.
