<main id="rhwp-host" data-file-id="<?php p($_['fileId']); ?>" data-studio-url="<?php p($_['studioUrl']); ?>">
    <h1 id="document-name">RHWP 문서 편집기</h1>
    <p id="document-mode" aria-live="polite">권한 확인 중…</p>
    <p>시험 단계: 복잡한 문서의 내용·서식 보존은 검증되지 않았습니다. 중요한 문서는 Nextcloud에서 사본을 만든 뒤 편집하세요.</p>
    <div class="rhwp-controls">
        <button id="save" disabled>Nextcloud에 저장</button>
        <button id="copy" disabled>편집 사본 다운로드</button>
        <label for="save-as-name">새 파일 이름</label>
        <input id="save-as-name" type="text" maxlength="200" autocomplete="off" disabled>
        <button id="save-as" disabled>다른 이름으로 저장</button>
        <label><input id="autosave" type="checkbox" disabled> 자동 저장 (30초마다)</label>
        <a id="reopen" target="_blank" rel="noopener">최신 원본을 새 창에서 열기</a>
        <a id="files-link" target="_blank" rel="noopener">Files 목록을 새 창에서 열기</a>
        <a id="login-link" target="_blank" rel="noopener">새 창에서 로그인</a>
    </div>
    <p id="save-status" role="status" aria-live="polite" tabindex="-1">문서 여는 중…</p>
    <p id="save-help">버튼 또는 Ctrl+S(macOS: ⌘S)로 Nextcloud에 저장하세요. 내용 손실·구조 변경이 감지되면 원본 저장을 차단합니다. 실패 시 창을 유지하고 사본을 다운로드하세요.</p>
    <p>Esc는 편집 창을 닫지 않습니다. 변경 내용이 있으면 창 닫기·새로고침 경고에서 취소해 편집을 계속할 수 있습니다. 새 창이 열리지 않으면 브라우저 팝업 설정을 확인하세요.</p>
    <div id="rhwp-editor" aria-label="RHWP 문서 편집기"></div>
</main>
<script type="module" nonce="<?php p($cspNonce); ?>" src="<?php p($_['hostScript']); ?>"></script>
