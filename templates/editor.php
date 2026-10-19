<link rel="stylesheet" href="<?php p($_['hostStyle']); ?>">
<main id="rhwp-host" data-file-id="<?php p($_['fileId']); ?>" data-draft-user="<?php p($_['draftUser']); ?>" data-studio-url="<?php p($_['studioUrl']); ?>" data-menu-style="<?php p($_['menuStyle']); ?>">
    <h1 id="document-name" hidden>RHWP 문서 편집기</h1>
    <p id="document-mode" hidden>권한 확인 중…</p>
    <div id="rhwp-controls" hidden>
        <button id="save" disabled>Nextcloud에 저장</button>
        <button id="show-save-as" aria-haspopup="dialog" aria-controls="save-as-dialog" disabled>다른 이름으로 저장…</button>
        <button id="copy" disabled>편집 사본 다운로드</button>
        <button id="export-thumbnail" disabled>첫 페이지 썸네일 다운로드 (PNG)</button>
        <button id="export-doc" disabled>Word 호환 DOC 다운로드 (HTML 기반)</button>
        <button id="export-pdf" disabled>PDF로 내보내기…</button>
        <button id="print-document" disabled>인쇄… (Ctrl+P)</button>
        <button id="show-local-fonts" disabled aria-expanded="false" aria-controls="local-font-panel">로컬 글꼴 불러오기…</button>
        <section id="local-font-panel" class="nc-menu-panel" hidden aria-labelledby="local-font-title">
            <h2 id="local-font-title">이 기기의 글꼴 사용</h2>
            <p>설치된 글꼴은 직접 감지할 때 브라우저 권한을 요청합니다. 미지원 브라우저에서는 현재 문서의 글꼴만 확인합니다. 감지 결과는 이 브라우저에 보관되며 서버에 전송하지 않습니다.</p>
            <button id="detect-local-fonts" disabled type="button">설치된 글꼴 감지</button>
            <label for="local-font-file">글꼴 파일 선택 (TTF/OTF)</label>
            <input id="local-font-file" type="file" accept=".ttf,.otf" disabled>
            <p>파일당 16 MiB, 한 창에서 최대 16개·합계 64 MiB. 선택한 파일은 현재 창에서만 사용하며 서버에 업로드하거나 문서에 포함하지 않습니다. 새 창이나 다시 열기에서는 다시 선택하세요.</p>
            <button id="clear-local-fonts" disabled type="button">불러온 글꼴·감지 기록 지우기</button>
            <p id="local-font-status" role="status" aria-live="polite"></p>
            <ul id="local-font-list" aria-label="불러온 글꼴"></ul>
        </section>
        <label><input id="autosave" type="checkbox" disabled> 자동 저장 (30초마다)</label>
        <label><input id="draft-enabled" type="checkbox" disabled> 이 브라우저에 복구 초안 보관 (30초마다·7일)</label>
        <section id="draft-panel" class="nc-menu-panel" hidden>
            <p id="draft-status" role="status"></p>
            <select id="draft-list" aria-label="이 파일의 복구 초안"></select>
            <button id="draft-restore" type="button">선택한 초안 복구</button>
            <button id="draft-delete" type="button">선택한 초안 삭제</button>
        </section>
        <a id="reopen" target="_blank" rel="noopener">최신 원본을 새 창에서 열기</a>
        <a id="files-link" target="_blank" rel="noopener">Files 목록을 새 창에서 열기</a>
        <a id="login-link" target="_blank" rel="noopener">새 창에서 로그인</a>
        <button id="show-save-help" aria-expanded="false" aria-controls="save-help-panel">저장 도움말…</button>
        <section id="save-help-panel" class="nc-menu-panel" aria-labelledby="save-help-title" hidden>
            <h2 id="save-help-title">저장 도움말</h2>
            <p>시험 단계: 복잡한 문서의 내용·서식 보존은 검증되지 않았습니다. 중요한 문서는 Nextcloud에서 사본을 만든 뒤 편집하세요.</p>
            <p id="save-help">파일 메뉴 또는 Ctrl+S(macOS: ⌘S)로 Nextcloud에 저장하세요. 내용 손실·구조 변경이 감지되면 원본 저장을 차단합니다. 실패 시 창을 유지하고 사본을 다운로드하세요.</p>
            <p>썸네일은 현재 편집 내용의 첫 페이지 PNG입니다. DOC는 HTML 기반 Word 호환 파일이며 고급 서식이 달라질 수 있습니다. PDF는 브라우저 인쇄 창에서 ‘PDF로 저장’을 선택하세요. 인쇄는 미리보기 창의 인쇄 버튼에서 프린터를 선택합니다. 출력은 Nextcloud 원본 저장과 별개입니다.</p>
            <p>Esc는 편집 창을 닫지 않습니다. 변경 내용이 있으면 창 닫기·새로고침 경고에서 취소해 편집을 계속할 수 있습니다. 새 창이 열리지 않으면 브라우저 팝업 설정을 확인하세요.</p>
        </section>
    </div>
    <template id="save-as-template">
    <dialog id="save-as-dialog" aria-labelledby="save-as-title" hidden>
        <h2 id="save-as-title">다른 이름으로 저장</h2>
        <div class="nc-folder-toolbar">
            <button id="folder-home" type="button">내 파일</button>
            <button id="folder-up" type="button" disabled>상위 폴더</button>
            <button id="folder-refresh" type="button">새로고침</button>
        </div>
        <p id="folder-path" aria-label="저장할 폴더">폴더 불러오는 중…</p>
        <form id="folder-search-form" role="search">
            <input id="folder-search" type="search" maxlength="200" aria-label="현재 폴더에서 검색" placeholder="현재 폴더에서 검색">
            <button type="submit">검색</button>
        </form>
        <p id="folder-status" role="status" aria-live="polite"></p>
        <ul id="folder-entries" aria-label="폴더와 파일"></ul>
        <div class="nc-folder-toolbar">
            <button id="folder-previous" type="button" disabled>이전</button>
            <span id="folder-page"></span>
            <button id="folder-next" type="button" disabled>다음</button>
        </div>
        <label for="save-as-name">파일 이름</label>
        <input id="save-as-name" type="text" maxlength="200" autocomplete="off" disabled>
        <label for="save-as-format">저장 형식</label>
        <select id="save-as-format" aria-describedby="format-help"><option value="hwp">HWP</option><option value="hwpx">HWPX</option></select>
        <p id="format-help">형식 변경은 내용·서식 검사를 통과한 경우에만 저장합니다. 기존 원본은 유지됩니다.</p>
        <p id="save-as-error" role="alert" hidden></p>
        <section id="overwrite-confirm" aria-labelledby="overwrite-question" hidden>
            <p id="overwrite-question"></p>
            <button id="overwrite-cancel" type="button">덮어쓰지 않음</button>
            <button id="overwrite-accept" type="button">덮어쓰기</button>
        </section>
        <div class="nc-save-actions">
            <button id="cancel-save-as" type="button">취소</button>
            <button id="save-as" type="button" disabled>저장</button>
        </div>
    </dialog>
    </template>
    <p id="save-status" role="status" aria-live="polite" tabindex="-1">문서 여는 중…</p>
    <div id="rhwp-editor" aria-label="RHWP 문서 편집기"></div>
</main>
<script type="module" nonce="<?php p($cspNonce); ?>" src="<?php p($_['hostScript']); ?>"></script>
