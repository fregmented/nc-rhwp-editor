<!doctype html>
<html lang="ko">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>RHWP 자체 호스팅 PoC</title>
    <link rel="icon" href="<?php p($_['assetBase']); ?>favicon.ico">
    <link rel="stylesheet" href="<?php p($_['hostStyle']); ?>">
    <script type="module" nonce="<?php p($cspNonce); ?>" src="<?php p($_['hostScript']); ?>"></script>
</head>
<body>
    <main id="poc" data-studio-url="<?php p($_['studioUrl']); ?>">
        <h1>RHWP 자체 호스팅 PoC</h1>
        <p>로컬 HWP/HWPX 사본을 편집하고 내보냅니다. Nextcloud 원본 저장은 아직 제공하지 않습니다.</p>
        <div class="controls">
            <label>문서 선택 <input id="document" type="file" accept=".hwp,.hwpx" disabled></label>
            <button id="export" disabled>원본 형식으로 내보내기</button>
        </div>
        <p id="status" role="status" aria-live="polite">편집기 준비 중…</p>
        <div id="editor" aria-label="RHWP 문서 편집기"></div>
    </main>
</body>
</html>
