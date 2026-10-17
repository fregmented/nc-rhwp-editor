#!/bin/sh
set -eu
cd /workspace
node tools/upstream.mjs verify
cd .upstream/build-source/rhwp-studio
npm ci --no-audit --no-fund
cp ../pkg/rhwp.js ../pkg/rhwp_bg.wasm public/
# P0: 공식 Studio 빌드 재현용. PWA/경로 격리는 P1 게이트이며 아직 배포하지 않는다.
RHWP_DISABLE_EXTERNAL_WEBFONTS=1 RHWP_WITHOUT_HWPCTRL=1 npx vite build --base=./
find dist -type f -print0 | sort -z | xargs -0 sha256sum > /workspace/artifacts/studio-sha256.txt
