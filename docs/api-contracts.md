# P0 실제 API 확인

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
대신하지 않는다. 파일 컨트롤러는 P2 범위다.
