<main id="rhwp-host" data-file-id="<?php p($_['fileId']); ?>" data-studio-url="<?php p($_['studioUrl']); ?>">
    <h1 id="document-name">RHWP 문서 편집기</h1>
    <p>시험 단계: 복잡한 문서의 내용·서식 보존은 검증되지 않았습니다. 중요한 문서는 Nextcloud에서 사본을 만든 뒤 편집하세요.</p>
    <div class="rhwp-controls">
        <button id="save" disabled>Nextcloud에 저장</button>
        <button id="copy" disabled>편집 사본 다운로드</button>
        <a id="reopen" target="_blank" rel="noopener">최신 원본을 새 창에서 열기</a>
    </div>
    <p id="save-status" role="status" aria-live="polite" tabindex="-1">문서 여는 중…</p>
    <p id="save-help">저장은 위 버튼으로 실행하세요. Ctrl+S는 Nextcloud에 저장하지 않습니다. 실패 시 창을 유지하고 사본을 다운로드하세요.</p>
    <div id="rhwp-editor" aria-label="RHWP 문서 편집기"></div>
</main>
<script type="module" nonce="<?php p($cspNonce); ?>" src="<?php p($_['hostScript']); ?>"></script>
