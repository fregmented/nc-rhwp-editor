#!/bin/sh
set -eu
cd /workspace/.upstream/build-source
test "$(git rev-parse HEAD)" = 1a76570e833917d15817415a53c09ad61ab3203f
git diff --exit-code HEAD -- .
test -z "$(git ls-files --others -- src crates bindings vendor build.rs .cargo scripts tools rhwp-shared)"
test "$(rustc --version | cut -d ' ' -f 2)" = 1.93.1
rustup target add wasm32-unknown-unknown
if ! command -v wasm-pack >/dev/null 2>&1; then
  cargo install wasm-pack --version 0.15.0 --locked
fi
test "$(wasm-pack --version)" = 'wasm-pack 0.15.0'
# --locked를 cargo에 전달하며 wasm-opt의 별도 자동 다운로드를 피한다.
wasm-pack build --target web --release --no-opt -- --locked
sha256sum pkg/rhwp.js pkg/rhwp_bg.wasm > /workspace/artifacts/wasm-sha256.txt
