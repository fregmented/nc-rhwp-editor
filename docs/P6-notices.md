# P6 배포 고지 보완

2026-10-18. 기존 CanvasKit 감사 1건과 npm 15개·Cargo workspace 3개의 누락을 해소했다.
수집한 원문을 `licenses/`에 보존하고 출처 URL·commit·SHA-256을 기록한다.
보수적 전체 목록을 유지하며, 미사용 native/빌드 도구를 제거해 누락을 숨기지 않는다.

## 변경과 근거

- npm README에 담긴 MIT 전체 본문 5개를 보존했다. Puppeteer는 모노레포 경로를,
  Rollup/Rolldown native는 동일 버전의 상위 게시 optionalDependencies를 대조했다.
- `@nodable/entities`의 source manifest 버전 불일치는 npm 배포 src 전체와 게시 gitHead의
  파일 해시 대조로 확인했다. `byte-length`의 MIT·author 선언 원본과 표준 MIT 허가문을
  함께 제공하며 원본에 없는 저작권 연도·문구를 만들지 않았다.
- 개별 license 필드가 없는 RHWP 내부 crate 3개는 고정 저장소 root MIT와 원본 Cargo.toml을
  제공한다. crate별 명시적 라이선스 선언으로 표시하지 않는다.
- CanvasKit 0.42.0 npm 게시 커밋 `e2def78fa232884d4aedcf3ad92d4a0dd673b898`의
  DEPS·GN·compile.sh를 보존한다. Skia 내부 BSD/skcms/ETC1, 외부 15개와 Emscripten 런타임,
  내장 NotoMono를 포함한다. 배포 WASM이 npm 원본과 동일한지 확인한다.
- FreeType FTL 및 내부 별도 허가문, IJG README와 필수 크레딧,
  ICU의 전이 고지, Emscripten의 musl·LLVM 런타임 고지를 포함했다.
- 36개 WOFF2 고지는 기존 고정 원문을 유지한다. CanvasKit 내장 NotoMono의 별도 OFL은
  실제 TTF name 테이블의 원 저작권·OFL 1.1 선언과 대조했다.
- 중첩 설치된 동일 npm 버전은 integrity와 라이선스를 대조한 후 SBOM ID를 하나로 합친다.
  각 설치 경로는 속성에 모두 남긴다. 최종 검사는 ID 유일성과 모든 고지 경로를 확인한다.

최종 크레딧과 대안 라이선스 선택은 [licenses/NOTICE.md](../licenses/NOTICE.md)를 따른다.
고지 집합은 링크 최적화 후 최소 목록이 아니며 CanvasKit 재현 빌드를 수행했다는 뜻도 아니다.
패키징은 네트워크 없이 보관된 원문을 검증한다. 의존성 변경 시 고지 출처를 다시 수집·검토한다.

## 재현과 검증

프로젝트의 고정 Docker Node 환경에서 실행한다. Cargo cache는 compose.p6.yaml의 읽기 전용 마운트를 쓴다.

```sh
node tools/p6/inspect-notices.mjs
node tools/p6/complete-notices.mjs
node tools/p6/collect-canvaskit-notices.mjs
# 고정 Python 컨테이너에서 (외부 라이브러리 불필요):
python tools/p6/canvaskit-font-metadata.py
node tools/p6/verify-notices.mjs
node --test tests/release/notices.test.mjs
npm run package
node tools/p6/verify-notice-package.mjs
```

수집 명령은 공식 npm/GitHub/Gitiles 네트워크가 필요하다. 완성된 `sources.json`의 고정 commit과
원문 해시가 배포 입력이며, 태그 조회만으로 라이선스 본문을 신뢰하지 않는다.
Docker 원문 검증 및 변조·폰트 삭제·버전 변경 차단 4개 테스트 PASS.
최종 SBOM 816개 구성요소의 모든 고지 경로, 파일 1,314개의 manifest·archive 해시,
기존 시험본의 실행 파일 76개 동일성 PASS. 보완 고지 22개 구성요소와 CanvasKit 내부 18개,
원문·근거 파일 91개를 대조했다. 고지 blocker는 0개다.
결과는 `artifacts/p6-notice-tests.log`, `artifacts/p6-notice-package.json`에 남긴다.
앱 실행 동작을 변경하지 않아 기능 E2E는 재실행하지 않았으며 기존 P6 통과 증거를 유지한다.

고지 완료 후에도 설치 후보 상태는 유지한다. 추가 운영 환경·규모 시험과 정식 서명·태그는
[릴리스 체크리스트](P6-release-checklist.md)의 잔여 작업이다.

## 앱 자체 MIT 전환

2026-10-18 사용자 요청에 따라 앱 자체 LICENSE와 Nextcloud/composer/npm·SBOM 선언을 MIT로 바꿨다.
Studio의 앱 고지는 APP-MIT.txt로 교체하고 APP-AGPL.txt를 제거한다. 서드파티 원문은 유지한다.
Docker 패키지 검증으로 MIT 선언·전체 manifest·고지 경로·이전 앱 고지 제거를 확인한다.
기존 기능 시험본과 비교할 때 의도적으로 바꾼 appinfo/info.xml 및 앱 라이선스 고지 2개만 제외하고,
나머지 74개 실행 자산은 같은 SHA-256을 요구한다. 기능 E2E는 재실행하지 않는다.
실행 결과 PASS: MIT 선언·고지 경로 816개·manifest 1,314개·실행 자산 74개 동일성 확인.
검증 로그는 `artifacts/p6-mit-package.log`에 기록한다.
