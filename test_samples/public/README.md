# 공개 기본 fixture

`tools/public-fixtures.mjs`가 고정 RHWP WASM과 MIT 빈 문서 템플릿으로 직접 생성한다.
생성 텍스트 `Nextcloud RHWP P0 synthetic fixture 2026`은 CC0-1.0으로 제공한다.
템플릿의 [RHWP MIT 라이선스](../../licenses/RHWP-MIT.txt)를 함께 보존한다.

파일 크기·SHA-256·지원 범위는 `manifest.json`에 기록한다. HWP/HWPX의 기본 텍스트
자기 재로드만 확인하며 한컴 호환성·외관·복잡한 문서 무손실 왕복은 미검증이다.
원본 사용자의 문서나 개인정보를 포함하지 않는다.

`output-basic.hwp`·`output-basic.hwpx`는 `tools/p7-output-corpus.mjs`가 위 기본 파일의
별도 복사본에 CC0-1.0 텍스트 `한글 출력`을 넣어 생성한다. P7-06~08의 한글 썸네일·DOC·PDF·인쇄
검사용이며 기존 기본 fixture는 수정하지 않는다. 동일한 MIT 템플릿 라이선스를 따른다.
