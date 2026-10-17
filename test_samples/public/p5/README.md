# P5 공개 합성 코퍼스

`tools/p5-corpus.mjs`가 공개 P0 샘플의 복사본과 고정 RHWP WASM API로 생성한다.
생성 텍스트·1픽셀 그림은 CC0-1.0, RHWP 기본 문서 템플릿은 MIT다.
사용자 비공개 문서는 포함하지 않는다. 암호 샘플의 공개 시험 암호는 `p5-fixture`다.

| 파일 | 정의한 검사 지표 |
|---|---|
| table.hwp/hwpx | 2×2 표, 셀 텍스트, 여백·테두리·배치 속성 |
| equation.hwp/hwpx | 수식 스크립트와 크기·색상 속성 |
| headerFooter.hwp/hwpx | 머리말·꼬리말 텍스트 및 구조 |
| footnote.hwp/hwpx | 각주 번호·텍스트·문단 수 |
| sections.hwp/hwpx, multi-section.hwpx | 실제 두 섹션, 섹션 속성, 본문 텍스트 |
| font.hwp/hwpx | 글꼴 목록, 글자 속성, 굵게·크기 |
| image.hwp/hwpx | 1픽셀 PNG 바이트와 그림 속성 |
| metadata.hwpx | 사용자 제목이 있는 문서: 서버에서 원본 수정 차단 |
| password.hwp/hwpx | 실제 암호화 출력: 무암호 열기 거절, 원본 수정 차단 |

`manifest.json`의 `preserved`는 개체별 지표 비교 결과이며, `blocked`는
더 넓은 구조 검사와 손실 보고를 적용한 최종 저장 차단 결과다.
기존 엔진이 표 배치와 HWPX 서식 일부를 조용히 변경하므로 차단되는 조합이 있다.
지원하지 않는 복합 개체는 원본 저장이 거절될 수 있다.
한컴에서 만든 원본, 병합·중첩 표, 외관, 모든 메타데이터의 보존을 증명하는 코퍼스는 아니다.
