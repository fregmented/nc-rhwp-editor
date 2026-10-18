# 실제 API 계약 (P0·P2·P3)

근거 RHWP 커밋: `1a76570e833917d15817415a53c09ad61ab3203f`.

| 공개 SDK | 실제 계약 |
|---|---|
| `createEditor(container, options?)` | `Promise<RhwpEditor>`, `studioUrl`을 명시해야 함 |
| `loadFile(data, fileName?, options?)` | `ArrayBuffer \| Uint8Array` → `Promise<LoadResult>` |
| `exportHwp()` / `exportHwpx()` | `Promise<Uint8Array>`, 호스트 영속화와 별개 |
| `notifySaved(fileName?)` | `Promise<{ok:true;wasDirty:boolean}>`; `notify-saved-v1` capability 필요 |
| `destroy()` | iframe/transport 제거 |

실제 구현·타입은 `.upstream/build-source/npm/editor/index.js`, `index.d.ts`.
상위 테스트의 `transport.test.mjs`, `notify-saved-v1.contract.test.mjs`,
`load-file-options.contract.test.mjs` 등과 앱 export 계약 테스트를 실행한다.
이는 mock MessageChannel/transport 검사이며 실제 iframe/WASM 왕복 검증은 P1이다.

주의: `loadFile()`의 `suppressDialogs` 기본값은 `true`여서 검증 안내창을 생략한다.
이는 무손실 판정이 아니므로 P5 저장 안전성 정책이 필요하다.
`onDocumentChanged()`는 에이전트 apply/revert 전용이며 일반 dirty 이벤트로 쓰지 않는다.
`exportHwpWithReport()`/`exportHwpxWithReport()`는 WASM 공개 함수지만 embed SDK의
byte-only export와 다르다. P5에서 브리지 손실 보고 경로를 확인한다.

`@nextcloud/files` 4.0.0의 실제 `dist/actions/fileAction.d.ts`:

```typescript
interface IFileAction {
  id: string
  displayName: (context: ActionContext) => string
  iconSvgInline: (context: ActionContext) => string
  enabled?: (context: ActionContext) => boolean
  exec: (context: ActionContextSingle) => Promise<boolean | null>
}
```

과거 `exec(node, view, dir)` 형태를 복사하지 않는다. `src/contracts.ts`는 실제 패키지
타입과 SDK 필수 표면을 타입 검사에 포함한다. 액션 등록은 P4에서 한다.

NC 35 이미지에서 확인한 공개 API: `OCP\AppFramework\Bootstrap\IBootstrap`,
`IRootFolder::getUserFolder()->getById()`, `File::isReadable()/isUpdateable()`,
`getContent()/putContent()/getETag()` 및 `OCP\Share\IManager`.
P0 테스트는 서버 OCP API의 실제 권한 의미를 확인하며 로그인/CSRF/REST API 검증을
대신하지 않는다. 파일 컨트롤러의 실제 HTTP 검증은 P2에서 추가했다.

## P2 서버 파일 API

앱 상대 경로는 `/api/files/{fileId}/meta`(GET), `/api/files/{fileId}/content`(GET/PUT)이다.
`FileController`와 `DocumentService`는 NC AppFramework DI로 생성한다. `NoAdminRequired`만
지정하고 로그인·2FA·CSRF 기본 검증을 유지한다. GET 데이터 경로도 CSRF 토큰이 필요하다.

P3의 `/editor/{fileId}`는 NC의 `RENDER_AS_BASE` 레이아웃을 사용한다. 사용자 레이아웃의
세션 감시기가 로그인 화면으로 강제 이동하는 동작을 피하고, 편집 화면을 유지한다.
라우트의 로그인·2FA 검증은 그대로 유지한다. NC가 제공하는 CSRF 토큰과
웹 루트 설정을 `@nextcloud/axios` 2.6.0 및 `@nextcloud/router` 3.2.0에서 읽는다.
안전한 GET 셸만 `NoCSRFRequired`이며 파일 API의 CSRF 검증은 유지한다.
메타/content ETag가 다르면 열기를 거절한다. PUT 성공 JSON·헤더의 ETag 일치와
fileId·포맷을 검사한 뒤 `notifySaved()`를 호출한다. 잘못되거나 유실된 응답은 성공으로 처리하지 않는다.
복사 다운로드와 모든 업로드 실패는 `notifySaved()`를 호출하지 않는다.

메타데이터 및 PUT 성공은 다음 필드의 JSON과 동일한 `ETag` 헤더를 반환한다.

```json
{"fileId":123,"name":"report.hwpx","format":"hwpx","size":12345,"etag":"\"opaque-revision\"","canRead":true,"canUpdate":true,"maxDocumentBytes":16777216}
```

`etag` 필드에는 HTTP strong ETag의 큰따옴표를 포함한다. P3에서 발견한 NC Local의
동일 초·동일 크기 쓰기 ETag 재사용에 대응해, 잠금 안에서 읽은 바이트의 SHA-256과
NC ETag를 합성한 앱 revision을 사용한다. NC의 원래 ETag와는 다른 불투명 토큰이다.
내용이 같은 재저장의 토큰은 동일할 수 있다. 값을 분해·재인코딩하지 않고
`If-Match`에 그대로 전달한다. 단일 strong ETag만 허용하며 `*`, weak ETag, 목록은 412다.
`canUpdate`는 NC 권한에 더해 보호 문서 및 서버 암호화 제한을 반영한 UI 힌트다.
매 저장 시 서버가 권한·형식을 다시 평가한다. 여러 가시 경로가 같은 ID를 반환하면 404로 거절한다.

GET content는 `application/octet-stream`, attachment disposition(안전한 ASCII fallback과
RFC 5987 UTF-8 파일명), Content-Length와 ETag를 반환한다.
모든 앱 응답에는 `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`를 지정한다.
NC File stream을 크기 제한이 있는 임시 디스크 스냅샷으로 복사한 후 전송하므로 원본/ETag가 일치한다.

PUT은 raw binary와 `Content-Type: application/octet-stream`만 허용한다.
업로드는 제한+1 바이트까지 디스크에 staging하며 헤더만 믿지 않는다.
확장자·NC MIME allowlist와 실제 CFB/ZIP 컨테이너를 함께 검사한다.
HWP는 HWP5 CFB/FileHeader·BodyText·DocInfo, HWPX는 mimetype과 핵심 XML을 검사한다.
ZIP 중복 이름·경로 순회·암호화·과도한 항목/팽창 크기, XML DTD/entity는 거절한다.
이는 serializer 무손실·내용 의미·한컴 호환성 검증을 대체하지 않는다.
HWP의 DIFAT 확장 및 제한을 벗어난 큰 XML은 보수적으로 거절한다.

| 상태 | 앱 code 예시 | 의미 |
|---|---|---|
| 401 | `unauthenticated` | 서비스에서 세션 없음 |
| 403 | `read_only`, `access_denied` | 읽기 전용·파일 작업 권한 부족 |
| 404 | `file_not_found` | 미공유·없음·폴더·모호한 다중 경로 |
| 412 | `revision_conflict` | 이전/허용하지 않는 ETag |
| 423 | `file_locked`, `save_preparation_failed` | 앱 또는 Node 잠금 경쟁 |
| 428 | `if_match_required` | 조건부 저장 헤더 누락 |
| 413 | `document_too_large`, `server_memory_limit` | 설정한 바이트/메모리 방어선 초과 |
| 415 | `unsupported_format`, `unsupported_content_type` | 파일 형식·요청 media type 미지원 |
| 422 | `invalid_document`, `protected_document`, `empty_document` | 잘못된 컨테이너·보호 문서·빈 바이트 |
| 507 | `insufficient_storage`, `staging_failed` | 식별 가능한 공간 부족 |
| 500/503 | `internal_error`, `locking_required`, `write_guard_unavailable` 등 | 내부 오류·필수 설정/이벤트 문제 |
| 500/507 | `save_failed_original_restored` | 실패 후 원본 바이트 복원, 새로 열기 필요 |
| 500/507 | `save_failed_recovery_retained` | 저장·복원 실패, 관리자 복구 필요 |

앱 오류 본문은 `{code,message}`다. **컨트롤러 이전 NC 보안 middleware 응답은 별도**다.
NC 35의 JSON 미인증 요청은 401, 무효/누락 CSRF는 412와
`{"message":"CSRF check failed"}`를 반환한다. 프런트는 상태 코드만 보고 ETag 충돌로
분류하지 말고 앱 `code`도 확인해야 한다.

## P2 저장 잠금과 이벤트 근거

설치한 NC 35.0.0.10의 공개 `Node::lock/changeLock/unlock`, `ILockingProvider`,
`BeforeNodeWrittenEvent`, `NodeWrittenEvent`, `HintException`, `File::putContent(resource)`를 사용한다.
앱은 NC private 클래스에 의존하지 않으며 아래 private 소스는 실행 순서 확인에만 사용했다.

- `lib/private/Files/View.php`: resource putContent가 shared 잠금 → pre-write hook →
  exclusive 승격 → 쓰기·파일 캐시 갱신 → shared 전환 → post-write hook 순으로 실행된다.
- `lib/private/Files/Node/HookConnector.php`: 해당 hook에서 공개 Node 이벤트를 발생시킨다.
- `lib/private/legacy/OC_Hook.php`: 일반 예외는 기록 후 삼키므로 사전 검증 거절은 공개
  `HintException`을 상속한 `ApiException`으로 쓰기를 중단한다.
- `lib/private/Lock/DBLockingProvider.php`: 같은 프로세스에서도 shared 잠금 중첩 시
  exclusive 승격을 거절한다. 따라서 외부 shared 잠금을 단순 중첩한 구현은 사용하지 않는다.

저장은 NC provider의 `rhwp:save:{globalFileId}` exclusive 키로 RHWP 요청을 직렬화한다.
**NC 자체 shared 잠금 안의 pre-write 이벤트에서** 사용자 가시 경로·권한·ETag·형식·
원본 바이트를 재확인하고 AppData 복구본을 만든다. 외부 Node/DAV 쓰기도 이 shared 잠금과 경쟁한다.
post-write 이벤트에서는 shared 잠금을 유지하고 실제 저장 바이트 SHA-256과 새 메타데이터를 확인한다.
임시 listener는 매 요청의 finally에서 제거한다. `filelocking.enabled=false`이면 저장을 거절한다.

DB provider의 서로 다른 PHP 프로세스와 서로 다른 사용자 HTTP 요청으로 확인했다.
NC 다중 노드/Redis/S3 운영 검증은 P6에 남으며, 잠금 TTL보다 긴 저장의 안전성을 주장하지 않는다.
NC 업그레이드 시 이벤트 위치·예외 전달·중첩 잠금 계약을 이 테스트로 다시 확인해야 한다.

## P7 저장 형식과 로컬 복구

`PUT /api/files/{fileId}/copy`의 `name`은 HWP/HWPX 확장자를 허용한다. 원본과
다른 형식은 별도 사본 저장에서만 선택하며 원본 `PUT .../content`의 형식 유지 규칙은 동일하다.
서버는 새 파일 이름의 형식으로 staged 바이트를 검증하고, 기존 파일 교체는 기존 대상의
형식·ID·경로·ETag를 재검사한다. 프런트는 손실 보고와 구조 왕복 검사를 통과해야 업로드한다.
HWP→HWPX에서는 `fillType=none`이고 무늬가 비활성인 경우의 표현 차이만 같은 의미로
비교한다. 활성 배경·무늬 및 다른 속성의 보존 검사는 유지한다. [변환 검증](hwp-hwpx.md)을 따른다.

로컬 초안의 복구는 HTTP 쓰기를 발생시키지 않는다. 초안의 이전 ETag를 그대로 조건부 저장에
사용하며 서버가 최신 revision과 다르면 412로 거절한다. 저장 위치·명시적 교체 확인은
초안 복구 뒤에도 동일한 계약을 따른다. 설치 경로·사용자·파일·창별 IndexedDB 분리는
브라우저 UI의 복구 대상 구분이며, 같은 브라우저 프로필의 디스크를 암호화하는 기능은 아니다.
