# 서드파티 고지

앱은 AGPL-3.0-or-later이며 RHWP SDK/Studio/엔진은 고정 커밋의 MIT 라이선스로 제공한다.
원문은 루트 `LICENSE`, `licenses/RHWP-MIT.txt`, 각 하위 디렉터리에 있다.
`SBOM.cdx.json`은 설치한 npm 그래프와 Cargo lock 그래프를 보수적으로 포함한다.
빌드 전용·native 도구를 포함하므로 목록의 모든 코드가 브라우저에 링크되었다는 뜻은 아니다.

## CanvasKit 0.42.0

npm의 게시 `gitHead`는 Skia `e2def78fa232884d4aedcf3ad92d4a0dd673b898`다.
`canvaskit/sources.json`에 이 커밋의 DEPS, 빌드 선언, 고정 의존성 리비전과 원문 SHA-256을 기록한다.
배포 WASM을 npm 원본 해시와 대조한다. 기본/full WebGL 빌드에 대한 보수적인 고지 상한 집합이며,
최적화 후 최소 링크 목록이나 바이너리 재현 빌드를 주장하지 않는다.
Skia BSD, skcms, ETC1, partition_alloc 및 각 외부 라이브러리 원문은 `canvaskit/`에 포함한다.
Emscripten 4.0.7 런타임과 musl/libc++/libc++abi/compiler-rt 등의 고지도 함께 제공한다.

This software is based in part on the work of the Independent JPEG Group.

Portions of this software are copyright © 2006-2026 The FreeType Project
(https://freetype.org). All rights reserved.
This software is based in part on the work of the FreeType Team.

FreeType의 이중 라이선스 중 FTL을 선택하며, 별도 허가를 가진 BDF/PCF/hash/gzip 및
HarfBuzz 유래 코드의 고지도 보존한다. libjpeg-turbo의 IJG/BSD 원문과 README.ijg를 포함한다.
CanvasKit 내장 Noto Mono는 글꼴 name 테이블의 `Copyright 2007 Google Inc. All Rights Reserved.`와
SIL OFL 1.1 선언을 대조하고 표준 OFL 본문·추출 메타데이터·원본 해시를 제공한다.

## npm·Cargo 보완 고지

`dependencies/sources.json`은 정확한 게시 tarball/lockfile integrity 또는 소스 커밋에 고지를 연결한다.
MIT 원문이 README에 있는 패키지는 전체 README를 보존한다. 모노레포는 해당 package.json을 대조한다.
Rollup/Rolldown native 생성 패키지는 같은 버전 상위 게시 패키지의 optionalDependencies를 대조하고
프로젝트 LICENSE 및 전이 고지 목록을 포함한다.

`@nodable/entities` 3.1.0의 게시 gitHead에는 manifest 버전이 3.0.0으로 남아 있다.
게시 패키지의 src 파일 전체를 해당 커밋과 바이트 단위로 대조한 뒤 저장소의 MIT 원문을 적용한다.
`byte-length` 1.0.2는 별도 원문 파일 없이 manifest에서 MIT와 저자 Dylan Piercey를 선언한다.
이를 원본 그대로 보존하고 표준 MIT 허가 본문을 별도로 제공한다. 저작권 연도·문구를 추정하지 않는다.
`batch-convert`, `rhwp-native-ffi`, `rhwp-subsecond`는 개별 Cargo license 필드가 없는 RHWP 내부 코드다.
고정 저장소 root MIT 원문과 각 Cargo.toml을 함께 제공하며, 개별 manifest에 MIT 선언이 있다고 표시하지 않는다.

36개 외부 WOFF2의 고지는 `fonts/` 및 `js/studio/fonts/SourceHanSerifK-OFL.txt`,
`js/studio/licenses/HappinessSans-License.pdf`에 있다. 각 원본 출처와 해시는 SBOM 및 sources.json을 따른다.
고지 완료는 운영 지원 범위 확대나 서명·정식 태그 발행을 의미하지 않는다.
