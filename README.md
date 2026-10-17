# Nextcloud RHWP

Nextcloud 35용 HWP/HWPX 편집 앱이다. **P1 자체 호스팅 PoC**에서 로그인 사용자는
로컬 문서 사본을 열고 편집·내보내기할 수 있다. Files 액션과 Nextcloud 원본 저장 API는
후속 P2~P4 범위다.
구현 계약은 [AGENT.md](AGENT.md), 단계는 [PLAN.md](PLAN.md)를 따른다.

## 고정 환경

| 구성 | 버전/근거 |
|---|---|
| Nextcloud | `35.0.0-apache`, 실제 서버 `35.0.0.10` |
| PHP | 이미지 `8.5.10`; NC 35 허용 범위 `>=8.3, <8.6` |
| Node | `24.14.0`; `@nextcloud/files` 4.0.0의 `^24.0.0` 요구사항 |
| Rust | RHWP `rust-toolchain.toml`의 `1.93.1` |
| wasm-pack | 업스트림 CI와 동일한 `0.15.0` |
| RHWP SDK/Studio/WASM | 모두 `0.8.7`, 커밋 `1a76570e833917d15817415a53c09ad61ab3203f` |
| 앱 파일 타입 | `@nextcloud/files` `4.0.0` |
| TypeScript | `7.0.2` |

Docker 이미지는 [compose.yaml](compose.yaml)의 digest로 고정한다.
[upstream.lock.json](upstream.lock.json)은 업스트림 Cargo/npm lockfile, SDK,
Vite 설정 및 내장 빈 문서의 SHA-256을 고정한다. 앱 npm 의존성은
`package-lock.json`으로 고정한다. PHP 외부 패키지 의존성은 없고 NC의 OCP autoload를 사용한다.

## 깨끗한 환경에서 재현 (PowerShell + Git + Docker Desktop)

전체 절차는 `./tools/run-p0.ps1` 한 번으로 실행하고 단계별 로그를 `artifacts/`에 남길 수 있다.
개별 실행 명령은 다음과 같다.

빌드 의존성 다운로드에는 인터넷이 필요하다. Node 24는 아래 환경 파일 생성과
소스 해시 검사에 사용하며 테스트·컴파일은 Docker에서 수행한다.

```powershell
./tools/fetch-upstream.ps1
node tools/init-env.mjs
docker compose run --rm node npm ci --no-audit --no-fund
docker compose run --rm node npm run verify:upstream
docker compose run --rm node npm run typecheck
docker compose run --rm node npm run test:sdk
docker compose run --rm node node --test '.upstream/build-source/npm/editor/tests/*.test.mjs'
docker compose run --rm rust sh /workspace/tools/build-wasm.sh
docker compose run --rm node sh /workspace/tools/build-studio.sh
docker compose run --rm node node tools/public-fixtures.mjs
docker compose up -d --wait nextcloud
docker compose exec -T -u www-data nextcloud sh /p0-tools/check-php.sh
```

WASM/Studio 산출물은 `.upstream/build-source/pkg`, `rhwp-studio/dist`에 생성된다.
SHA-256 목록은 `artifacts/`에 기록된다. Studio는 P0 재현 빌드 결과이며
PWA/CSP/동일 오리진 배포용으로는 아래 P1 전용 빌드를 사용한다.

## P1 자체 호스팅 PoC

깨끗한 환경에서는 `./tools/run-p1.ps1`로 소스·WASM·Studio 빌드, 앱 설치,
Chromium/Firefox 테스트를 실행한다. 기존 P0 환경에서는 다음 명령으로 P1을 추가한다.

```powershell
# fetch-upstream.ps1로 폰트까지 확보하고 npm ci 및 P0 WASM 빌드를 끝낸 상태
docker compose run --rm node sh tools/build-p1.sh
docker compose -f compose.yaml -f compose.p1.yaml up -d --wait nextcloud nextcloud-subdir
docker compose -f compose.yaml -f compose.p1.yaml exec -T -u www-data nextcloud sh /p0-tools/install-p1.sh
docker compose -f compose.yaml -f compose.p1.yaml exec -T -u www-data nextcloud-subdir sh /p0-tools/install-p1.sh
```

기존 Nextcloud 계정으로 로그인한 뒤 [로컬 PoC](http://localhost:8080/index.php/apps/rhwp/poc)를 연다.
하위 경로 인스턴스는 [하위 경로 PoC](http://localhost:8081/nextcloud/index.php/apps/rhwp/poc)다.
로컬 HWP/HWPX를 선택해 편집한 뒤 `원본 형식으로 내보내기`를 누르면 `-edited` 사본을 다운로드한다.
이 동작은 Nextcloud 원본 저장이 아니며 `notifySaved()`를 호출하지 않는다.

Studio는 인증된 `/studio` 템플릿으로 제공하고, JS/CSS/WASM/폰트는 앱 정적 자산으로 배포한다.
기본 외부 Studio URL을 사용하지 않고 `chrome=embed`를 명시한다.
PWA 플러그인·서비스워커 등록·manifest를 제외하며, 외부 웹폰트를 끈다.
기본 함초롬 계열은 번들 Noto로 대체한다. 원본 글꼴과 모양이 달라질 수 있다.

브라우저 검증에는 `compose.p1.yaml`의 고정 Playwright 이미지와 컨테이너 내부 HTTPS를 사용한다.
개발용 자체 서명 인증서만 테스트에서 허용하며, 호스트에는 HTTP 8080/8081만 노출한다.
테스트 계정/공유 준비와 신뢰 도메인 설정을 포함한 전체 명령은 `tools/run-p1.ps1`에 있다.
중지는 `docker compose -f compose.yaml -f compose.p1.yaml down`이며 데이터 볼륨은 보존한다.

검증 결과는 [P1 보고서](docs/P1-report.md), 라이선스 조사 범위는
[P1 라이선스 기록](docs/P1-licenses.md)에 있다.

NC는 [localhost:8080](http://localhost:8080)에서만 노출된다. SQLite + 로컬 스토리지이며
`nc-rhwp-p0`라는 Compose 프로젝트를 사용한다. 관리자 `p0-admin`, 테스트 계정
`p0-a`/`p0-b`의 비밀번호는 최초 생성된 **로컬 `.env`**에서 확인한다.
저장소·시험 로그에 이 값을 올리지 않는다. `.env`를 재생성해도 기존 볼륨 계정의
비밀번호는 바뀌지 않는다.

앱 소스는 `/p0-app`에 읽기 전용 마운트한 뒤 NC의 `custom_apps/rhwp`에 복사하여
설치한다. 이 방식으로 원본 코드와 독립적으로 실제 제거·재설치를 검증한다.
샘플은 웹 루트 밖 `/test_samples`에 읽기 전용 마운트한다.

환경 중지는 `docker compose down`이다. 데이터 볼륨은 보존된다.
빌드 로그를 남기려면 각 Docker 명령의 stdout/stderr를 `artifacts/`에 저장한다.
CI 구성은 [.github/workflows/p0.yml](.github/workflows/p0.yml)에 있다.

## 시험 범위와 한계

- SDK 계약: 실제 고정 소스의 upstream 테스트 + export 계약 검사. Studio 브라우저 E2E와 구분한다.
- PHP: 앱 문법/부트스트랩·설치/비활성화/재활성화/제거/재설치 및 OCP 파일 API.
- 계정 A/B: 원본 복사본으로 읽기 공유, 수정 공유, 미공유 조회, 공유 회수를 검증한다.
- 샘플: 사용자 제공 3개는 로컬 전용이다. [fixture 목록](tests/fixtures/README.md) 참조.
- 브라우저 RPC/CSP/폰트/WASM: P1에서 Chromium·Firefox 및 루트·하위 경로 조합을 검증한다.
- 복잡한 문서 무손실 왕복, 분산 잠금/충돌 저장, S3는 아직 미검증이다.

실행 결과는 [P0 검증 보고서](docs/P0-report.md)에 기록한다. 미실행은 통과로 간주하지 않는다.

## 라이선스

앱 소스는 [AGPL-3.0-or-later](LICENSE), RHWP는 [MIT](licenses/RHWP-MIT.txt)이다. RHWP의 라이선스 및
서드파티 고지는 `upstream.lock.json`으로 원본 해시를 확인한다.
P1 번들에는 업스트림 고지와 확보한 폰트 라이선스도 포함한다.
전체 배포 SBOM/개별 고지 완성은 P6 릴리스 게이트다.
