# P6 설치 패키지·회귀·운영 준비 보고서

실행일: 2026-10-18 (Asia/Seoul). 기준 소스는 P5 `7d882fe` 이후의 작업 트리다.
**판정: 기술 시험·배포 고지 PASS / 추가 운영 릴리스 게이트 잔여.**
고지 후속 보완은 [P6-notices.md](P6-notices.md)를 따른다.

## 변경 파일과 근거

- `appinfo/info.xml`, `composer.json`: NC 35, 앱 ID `nc-rhwp-editor`, PHP 8.3~8.5,
  AGPL 선언을 맞췄다. 실제 실행 PHP는 8.5.10이다.
- `tools/package-release.mjs`: 명시적 파일 목록으로 tar.gz 후보를 만들고 소스·빌드 스크립트,
  SBOM·고지·전체 파일 SHA-256·패키지 SHA-256을 넣는다. 비공개 입력·환경 파일은 제외한다.
  대응 소스/시험 코드는 `SOURCE.tar.gz`로 제공하고 실행 가능한 시험 PHP가 앱 웹 경로에
  풀려 배포되면 패키징을 실패시킨다. 원본 source archive는 웹 루트 밖에서만 풀어 사용한다.
- `licenses/fonts/`: Google/NAVER/Spoqa/Pretendard/GUST 공식 원문의 저작권문과
  라이선스를 저장하고 URL·SHA-256을 기록했다. 기존 Noto Sans KR의 Adobe/Source
  저작권문은 공식 Google Fonts 원문과 일치했다.
  Cafe24 두 WOFF2의 내장 저작권문과 공식 웹사이트 배포 정책·OFL 원문도 함께 포함했다.
  일부 npm/Cargo 누락 고지는 게시된 Git revision의 원문으로 보완했고,
  MIT workspace crate는 고정 RHWP root LICENSE를 포함한다.
- `tools/p6/`, `compose.p6.yaml`: PHPStan 2.1.32 PHAR의 고정 SHA-256, 독립 S3 볼륨,
  HTTPS Apache 프록시, 설치 수명주기·재현 절차를 추가했다.
- PHP 코드: DOMElement 가드, 불필요한 캡처·ZIP 기본값 제거와 API 타입 주석을 보완했다.
  raw PUT은 NC 35 실제 `Request::__get('put')` 계약을 유지한다.
- PHPStan은 level 5다. 참조 캡처를 동기 이벤트에서 변경하는 코드와 OCP의 불완전한
  throws 선언은 파일·식별자·개수로 한정해 예외 처리했다. Files 이벤트 런타임 가드와
  IRequest의 미선언 magic property도 근거를 코드 옆에 명시했다. 전체 baseline은 없다.
- CI에 P5와 P6를 연결했다. 원격 GitHub CI 자체 실행은 미검증이다.

## 실행 환경

| 항목 | 환경 |
|---|---|
| NC | `35.0.0.10` / `nextcloud:35.0.0-apache` 고정 digest |
| PHP | 8.5.10 |
| Node / Rust | 24.14.0 / 1.93.1, compose digest 고정 |
| 브라우저 | Playwright 1.58.2 이미지의 Chromium·Firefox |
| 기존 서버 | Local + SQLite, 루트와 `/nextcloud` |
| 추가 서버 | 독립 SQLite·Primary S3 objectstore 2종, 각각 HTTPS 프록시 `/nextcloud` |
| 실제 S3 호환 스토리지 | Garage 2.4.1 공식 이미지, digest 고정, 단일 노드 |
| 보조 에뮬레이터 | S3rver 3.7.1, npm integrity 고정, 시험 전용 |

S3rver의 `CopyObject`가 `%3A`를 decode하지 않아 NC `urn:oid:` 버전 복사에 실패했다.
서명 인증 후 controller에서만 copy source를 정상화하는 시험용 보정을 추가했다.
보정 전 저장 가드는 검증 이벤트 누락을 감지해 원본 쓰기를 차단했다.
앱의 가드·권한·revision 검사를 완화하지 않았다. 이 에뮬레이터 결과는 실제 운영 S3의
장애 특성이나 다중 노드 일관성을 입증하지 않는다.

추가로 보정 없는 실제 S3 호환 스토리지 Garage 2.4.1에 별도 Nextcloud와 프록시를
설치했다. 동일 PHP 잠금·오류 복원 검사와 Chromium·Firefox 편집 4개 조합을 통과했다.
Garage는 메타데이터/바이트를 독립 볼륨에 저장하며 Nextcloud의 Primary ObjectStore로
구성했다. 시험용 고정 키는 호스트 포트가 없는 격리 환경에서만 사용한다.

## 명령과 시험 증거

재현 진입점은 `./tools/run-p6.ps1`이다. 기존 환경에서는
`./tools/run-p6.ps1 -SkipP1`을 사용한다. P2~P5를 같은 작업 트리에서 방금 실행했을 때만
`-SkipRegression`을 사용한다. 모든 실행 시험은 Docker 내부에서 수행한다.

| 검사 | 판정 / 증거 |
|---|---|
| TypeScript strict + 미사용/분기 정적 검사 | PASS, `artifacts/p6-node-unit.log`, 최종 `artifacts/p6-tools.log` |
| SDK·프런트 단위 검사 | PASS 13개, `artifacts/p6-node-unit.log`, 최종 `artifacts/p6-tools.log` |
| PHPStan level 5 | PASS, `artifacts/p6-phpstan-current.log` 및 최종 서비스별 로그 |
| PHP 독립 컨테이너 검사 | PASS, 기본·손상·실제 암호화 HWP/HWPX 6개, `artifacts/p6-php-unit.log` |
| Primary S3 API/형식/잠금/실패 복원 | PASS, `artifacts/p6-s3-php.log` |
| Primary S3 versions | PASS, 2개 파일의 버전 조회·bytes 읽기, `artifacts/p6-s3-versions.log` |
| 프록시·S3 브라우저 | PASS, 4개 조합, `artifacts/p6-e2e.json` / `.log` |
| Garage Primary S3 API·잠금·복원 | PASS, `artifacts/p6-garage-php.log` |
| Garage 프록시·브라우저 | PASS, 추가 4개 조합, `artifacts/p6-garage-e2e.json` / `.log` |
| Garage versions | PASS, 2개 파일의 버전 bytes 읽기, `artifacts/p6-garage-versions.log` |
| 새 볼륨 최초 설치 | PASS, `nc-rhwp-p6-clean2` 프로젝트 `artifacts/p6-clean2-start.log`, `-setup.log`, `-php.log` |
| 설치 패키지 수명주기 | PASS, 루트·하위 경로·S3rver·Garage 4개 환경의 최종 lifecycle 로그 |
| P2~P5 전체 회귀 | PASS, API·저장·Files·자동저장/사본 전체 재통과 |

프록시 시험은 실제 키보드 편집 → 원본 형식 저장 → WASM으로 저장 바이트 텍스트 확인 →
이전 ETag PUT 412 → 편집기 재로드를 수행했다. 두 브라우저에서 외부 요청, pageerror,
CSP 위반, RHWP 자산 실패 응답과 서비스워커 등록은 0건이었다. 문서 응답의
`no-store`와 `nosniff`, iframe 동일 오리진도 assertion으로 검사했다.

수명주기는 tar.gz를 실제 `custom_apps`에 풀고 MANIFEST의 모든 SHA-256을 확인한 뒤
개발 installed_version 0.0.0 → 후보 0.0.1 업그레이드, 비활성화/재활성화,
제거/재설치를 실행한다. 각 단계에서 HWP/HWPX 사본의 ID·SHA-256과 서비스 접근을 검사한다.
이것은 이미 배포된 이전 정식 버전의 마이그레이션 검증과 다르다.

새 볼륨 시험 중 Docker 이미지 기본 config 파일의 소유권 문제를 재현했고,
`start-s3-nc.sh`에서 기본 config 복사 및 www-data 소유권을 보장했다. 수정 후 완전히
새 `nc-rhwp-p6-clean2` 환경의 최초 설치·권한·잠금·복원 검사를 통과했다.
두 일회성 clean 프로젝트는 `down`으로 종료했으며 볼륨은 삭제하지 않았다.

## 패키지·보안·데이터 손실 검토

산출물은 `artifacts/nc-rhwp-editor-0.0.1-candidate.tar.gz`와 `.sha256`이다.
파일 수·크기·보수적 의존성 그래프 수·미확보 고지는 `artifacts/p6-package.json`에 남긴다.
앱·Studio npm lock 전체, Cargo metadata 전체(미사용 native/build 항목 포함), 36개 폰트를
CycloneDX 1.6 SBOM으로 기록한다. 실제 런타임 도달 그래프만의 SBOM은 아니다.
후속 고지 보완 이후에는 누락·원문 해시 불일치 시 패키징을 중단한다.
`RELEASE-STATUS.json`에 고지 감사 결과와 후보 상태를 기록한다.

원본 fixture는 읽기 전용으로 마운트하고 사용자 시험 폴더의 사본만 수정한다.
패키지는 `.env`, 원본/비공개 문서, node_modules를 포함하지 않는다. 로그에는 문서 내용을
쓰지 않으며 새 S3 구성은 기존 로컬 볼륨에 적용하지 않는다. 세션·CSRF·ACL·revision,
검증 실패 시 write guard·복구본 보존 정책은 유지한다.

## 남은 게이트 / 다음 작업

1. 고지 누락은 후속 보완에서 해소했다. 빌드 전용·native를 포함한 보수적 목록을
   실제 최소 런타임 그래프로 축소하는 작업은 선택적 개선이다.
2. Garage 단일 노드 외 AWS/MinIO 및 공유 DB/Redis·다중 NC 노드에서 같은 시나리오 재실행.
3. 실제 디스크 고갈·worker 강제 종료 후 관리자 복구, 운영 규모 문서 메모리·시간 측정.
4. PHP 8.3/8.4, 한컴 외관 비교, 원격 CI와 정식 서명·태그.

[릴리스 체크리스트](P6-release-checklist.md)와 README의 설치·복구 절차를 따른다.
잔여 게이트가 있어 P6 전체 및 AGENT.md DoD 완료로 표시하지 않는다.

## 최종 실행 결과

다음 순서로 같은 작업 트리의 회귀를 완료했다.

```powershell
./tools/run-p2.ps1 -SkipP1
./tools/run-p3.ps1 -SkipP1
./tools/run-p4.ps1 -SkipP1
./tools/run-p5.ps1 -SkipP1 -SkipBuild
```

모든 명령 PASS. P5에서는 기존 고정 WASM·Studio·공개 코퍼스를 재사용했고 P3/P4의
호스트 번들은 재빌드했다. P2의 이동·삭제·공유 회수, P3 전체 오류/draft 회귀,
P4 Files·오류 UI, P5 Ctrl+S·dirty·동시성·보호 문서·사본/자동저장/실패 중지를 통과했다.
로그는 `artifacts/p2-*.log`, `p3-*.log`, `p4-*.log`, `p5-*.log`에 있다.

이어서 `./tools/run-p6.ps1 -SkipP1 -SkipRegression`도 **끝까지 PASS**했다.
최종 `p6-nextcloud-lifecycle.log`, `p6-nextcloud-subdir-lifecycle.log`,
`p6-nextcloud-s3-lifecycle.log`, `p6-garage-lifecycle.log`에서 설치 버전·manifest·
실행 PHP 범위·앱 제거/재설치·원본 보존을 확인한다. S3 두 구현의 사본 생성 경합도
`p6-s3-copy.log`, `p6-garage-copy.log`에서 통과했다.

처음 추가한 버전 검사에서 NC의 libxml 외부 파일 loader 제한으로 XML을 읽지 못했다.
`simplexml_load_string(file_get_contents(...))`로 시험 코드를 고친 뒤 버전 일치와 전체
P6 runner를 재통과했다. 앱의 XML이나 업그레이드 성공을 추정해서 통과시키지 않았다.

실행 후 배포 고지·SBOM·보고서를 보완해 후보를 다시 패키징했다. 실행 파일 76개의
SHA-256이 시험한 후보와 동일함을 `artifacts/p6-final-verify.json`에서 확인했고,
최종 4개 환경의 manifest·수명주기는 `artifacts/p6-final-*-lifecycle.log`에서 재통과했다.
당시 SBOM은 803개 항목이었다. 이후 [고지 보완](P6-notices.md)에서 CanvasKit 내부와 내장 폰트를
추가하고 중복 npm ID를 정리했다. 최신 크기·파일 수·구성요소 수는 `artifacts/p6-package.json`,
감사 결과는 `artifacts/p6-notice-package.json`과 패키지 `RELEASE-STATUS.json`을 따른다.
패키지 SHA-256은 옆의 `.sha256` 파일을 따른다.

이후 보고서 확정과 Git의 원문 고지 보존 속성만 보완했으며 앱 실행 파일은 바꾸지 않았다.
원문 고지가 Git symlink인 경우 경로 한 줄을 고지로 배포하지 않고, 같은 Git revision의
실제 대상 본문까지 수집한다. 마지막 변경도 고지·도구·보고서뿐이며 실행 파일 SHA-256을 다시 비교한다.
