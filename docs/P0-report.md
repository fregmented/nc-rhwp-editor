# P0 검증 보고서

검증일: 2026-10-17 (Asia/Seoul). 작업 기준: [PLAN.md](../PLAN.md), [AGENT.md](../AGENT.md).

**판정: P0-01~06 PASS / P0 Exit Gate 충족.** 실제 브라우저 편집기 통합은 P1 이후 범위다.

## 변경 파일

- 앱 골격: `appinfo/info.xml`, `appinfo/routes.php`, `lib/AppInfo/Application.php`, `composer.json`.
- 빌드·고정: `package.json`, `package-lock.json`, `tsconfig.json`, `upstream.lock.json`, `compose.yaml`, `tools/`.
- 계약·통합 검사: `src/contracts.ts`, `tests/frontend/`, `tests/php/p0.php`.
- CI: `.github/workflows/p0.yml`. 문서·코퍼스: `README.md`, `docs/api-contracts.md`, `test_samples/`, `tests/fixtures/`.
- 라이선스·제외 규칙: `LICENSE`, `licenses/RHWP-MIT.txt`, `.gitignore`, `.gitattributes`.

## 개발/검증 근거

RHWP SDK/Studio/WASM 0.8.7은 동일 커밋
`1a76570e833917d15817415a53c09ad61ab3203f`에서 확보했다.
lockfile과 SDK·툴체인·내장 템플릿 등 14개 입력 SHA-256은 `upstream.lock.json`에 있다.
공식 `rust-toolchain.toml`의 Rust 1.93.1과 wasm-pack 0.15.0을 사용한다.

NC 35.0.0 Docker 이미지의 실제 서버 버전은 35.0.0.10, PHP는 8.5.10이다.
이미지 내부 `lib/versioncheck.php`에서 PHP `>=8.3, <8.6`을 직접 확인했다.
`@nextcloud/files` 4.0.0의 Node `^24.0.0` 요구사항을 확인해 Node 24.14.0을 고정했다.
첫 Node 22 검사 결과는 최종 판정에 사용하지 않았고 Node 24에서 다시 검사했다.

PHP·TS·SDK·NC 검증은 Docker Linux 컨테이너에서 수행했다.
PowerShell 문법 확인과 로컬 환경/목록 생성은 테스트와 별도의 준비 단계다.

## 실행 명령 및 결과

| 명령 | 판정/근거 |
|---|---|
| `docker compose run --rm node npm ci --no-audit --no-fund` | PASS, 고정 의존성 설치 |
| `docker compose run --rm node npm run verify:upstream` | PASS, 최종 14개 SHA-256 |
| `docker compose run --rm node npm run typecheck` | PASS, SDK 메서드 반환 타입·Files 액션 context 시그니처 포함 |
| `docker compose run --rm node npm run build` | PASS, strict TS 컴파일 |
| `docker compose run --rm node npm run test:sdk` | PASS, 앱 export 계약 1개 |
| `docker compose run --rm node node --test .upstream/build-source/npm/editor/tests/*.test.mjs` | PASS, upstream SDK 계약 32개 |
| `docker compose run --rm node node tools/fixtures.mjs --check` | PASS, 사용자 원본 3개 SHA-256 불변 |
| `docker compose up -d --wait nextcloud` | PASS, SQLite/로컬 스토리지 NC 35 설치 |
| `docker compose exec -T -u www-data nextcloud sh /p0-tools/check-php.sh` | PASS, PHP lint/엔트리포인트/앱 생명주기/공유 권한 |
| 새 프로젝트 `nc-rhwp-p0-clean` + 새 `nc-html` 볼륨, 위 PHP 검사 | PASS, 수동 소유권 조정 없이 재현 |
| `docker compose run --rm rust sh /workspace/tools/build-wasm.sh` | PASS, Rust 릴리스 컴파일 9m 28s, wasm-pack 완료 |
| `docker compose run --rm node sh /workspace/tools/build-studio.sh` | PASS, lockfile 설치 후 Vite 프로덕션 번들·PWA 생성 |
| `docker compose run --rm node node tools/public-fixtures.mjs` | PASS, HWP/HWPX 생성 및 텍스트 자기 재로드 |

로컬 원본 로그: `artifacts/node-checks.log`, `app-checks.log`, `final-typecheck.log`,
`app-build.log`, `php-checks.log`, `php-clean-checks.log`, `wasm-build.log`, `studio-deps.log`,
`studio-build.log`, `public-fixtures.log`, `php-public-fixtures.log`.
로그와 대형 빌드 산출물은 Git에서 제외한다. CI 실행 시 로그는 artifact로 남기도록 구성했다.
GitHub Actions 원격 실행 자체는 NOT RUN이다.

완성된 WASM은 13,741,335 bytes이며 SHA-256은
`da6debf5624953824d6f5dba955dae0a54b7413f78e7de431f8898b550690688`이다.
JS glue SHA-256은 `70cde06a369fa7fd4fc8bc8f3d6acaee158596ba1a116a2c72159002b0b5654e`이다.
다른 머신에서 동일 바이트가 나오는지 교차 비교는 아직 하지 않았다.
Studio의 전체 산출물 체크섬은 `artifacts/studio-sha256.txt`에 있으며
같은 WASM이 `dist/assets/rhwp_bg-TIhpuP7m.wasm`으로 번들됐다.

PHP 검증은 전용 테스트 계정 `p0-a`/`p0-b`와 **샘플 복사본**을 사용했다.
16개 assertion에서 미공유 fileId 조회 차단, 읽기 전용 share의 `putContent` 거부,
수정 share의 쓰기·ETag 조회, 공유 회수 후 조회 차단을 확인했다.
앱 설치→비활성화→재활성화→제거(실제 파일 부재 확인)→재설치를 확인했다.
두 번째 독립 인스턴스는 검사 후 종료했고 기본 8080 인스턴스는 유지했다.
비공개 문서가 없는 CI 조건도 `artifacts/ci-samples/public`만 `/test_samples`에 마운트하여
같은 PHP 검사 전체를 다시 통과했다 (`artifacts/php-public-fixtures.log`).

## 보안·데이터 손실 검토

현재 앱은 빈 라우트 목록이며 파일 열기/쓰기 API를 노출하지 않는다.
SDK는 고정 로컬 소스만 의존하고, 외부 Studio 연결은 구현하지 않았다.
샘플은 웹 루트 밖 읽기 전용 마운트, 비밀번호는 Git 제외 `.env`에 둔다.
사용자 문서의 재배포 권한은 미확인이라 Git/CI/배포물에서 제외했다.
공유 테스트 쓰기는 테스트 사용자 폴더에 있는 복사본에만 수행했다.

## 남은 위험 / 다음 작업

- 브라우저 iframe/RPC/CSP/WASM, 외부 요청 0건, root/subdir, PWA 격리는 P1에서 검증한다.
- 공식 Studio 빌드는 `sw.js`/`workbox-*.js`를 생성한다. 이 산출물은 아직 NC에 배포하지 않았다.
- PHP 세션/CSRF/REST ACL·충돌 잠금과 버저닝은 P2에서 구현·검증한다.
- 문서 무손실 왕복·암호화·복잡한 개체는 미검증이다. 단순 자기 재로드와 구분한다.
- 배포용 폰트/서드파티 라이선스 전체 조사는 P1/P6 범위다.
- 작업 커밋에 본 보고서와 재현 스크립트를 함께 포함한다. 원격 PR은 생성하지 않았다.
