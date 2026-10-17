# P1 번들 및 라이선스 조사

RHWP SDK/Studio/WASM은 `upstream.lock.json`의 MIT 소스에서 빌드한다.
앱은 AGPL-3.0-or-later다. 빌드 산출물의 `js/studio/licenses/`에 RHWP MIT,
업스트림 서드파티 목록, 앱 라이선스를 복사한다. npm/Cargo 의존성 버전은
기존 lockfile을 유지한다. CanvasKit은 업스트림 npm lock의 자산이며 외부 CDN을 사용하지 않는다.

폰트는 같은 커밋의 `assets/fonts`에 포함된 36개 WOFF2만 복사한다.
원본 `FONTS.md`, Source Han Serif K OFL, Noto Sans KR OFL,
Happiness Sans 라이선스 PDF도 함께 배포 디렉터리에 포함한다.
다른 시스템/한컴/Microsoft 전용 폰트 파일은 수집하지 않는다.

업스트림 기본 함초롬/함초롱 바탕·돋움은 CDN을 가리킨다.
P1의 빌드 변환은 이 네 이름을 번들 Noto Serif KR/Noto Sans KR로 대체한다.
그 외 외부 웹폰트는 빌드 플래그로 비활성화하며, CSP도 외부 폰트/연결을 허용하지 않는다.
이는 글꼴 대체이므로 한컴 원본과 동일한 글꼴 모양을 보장하지 않는다.

조사 범위는 자체 호스팅 PoC다. 업스트림의 목록은 Cafe24/Happiness를 무료 배포,
나머지 대부분을 SIL OFL, Latin Modern Math를 GUST Font License로 분류한다.
P1 당시 남긴 전체 저작권문·CanvasKit/전이 의존성 고지 수집은
[P6 고지 보완](P6-notices.md)에서 보수적 전체 목록 기준으로 완료했다.
최적화 후 실제 링크 코드만의 최소 SBOM은 별도 후속 개선이다.

산출물별 SHA-256은 `artifacts/p1-bundle-sha256.json`에 기록한다.
폰트 원본 해시는 고정 커밋 Git blob 및 `upstream.lock.json`의 P1 자산 목록으로 검증한다.
