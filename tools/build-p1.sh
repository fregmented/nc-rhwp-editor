#!/bin/sh
set -eu
cd /workspace
node tools/upstream.mjs verify
test -f .upstream/build-source/assets/fonts/FONTS.md
test -f .upstream/build-source/pkg/rhwp_bg.wasm
cd .upstream/build-source/rhwp-studio
npm ci --no-audit --no-fund
cd /workspace
.upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-studio.mjs
node tools/package-studio.mjs
.upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-poc.mjs
.upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-editor.mjs
.upstream/build-source/rhwp-studio/node_modules/.bin/vite build --config tools/vite-files.mjs
