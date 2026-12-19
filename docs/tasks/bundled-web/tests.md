# Tests: Bundle the web app in the desktop installers (DUB-44)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | `tauri.web.json` runs the web `bundle` before `build:frontend` and maps `../../web/dist` to `web`; `web_dir` looks for `web/index.html` | tests/deploy/bundled-web.test.ts |
| AC2 | the `build` script and the macOS and Linux release builds pass `--config src-tauri/tauri.web.json`; `tauri.sidecars.json` resources are a map with THIRD-PARTY.txt | tests/deploy/bundled-web.test.ts |
| AC3 | every matrix entry's Rust targets include `wasm32-unknown-unknown`; a step installs wasm-bindgen-cli at Cargo.lock's version, before the build | tests/deploy/bundled-web.test.ts |
| AC4 | `tauri.conf.json` has no resources | tests/deploy/bundled-web.test.ts |
| AC5 | the Dockerfile adds tauri.web.json to both builds, the wasm target and wasm-bindgen-cli to both toolchains, and installs the web package | tests/deploy/bundled-web.test.ts |

The bundling itself only runs on GitHub's runners after the merge (GP1).
