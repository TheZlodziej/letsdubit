# Core: Bundle the web app in the desktop installers (DUB-44)

Core sentence: An installed desktop app (Windows, macOS, Linux) can serve the web Join app from its Local server, because every installer bundles the built web app as `web/` in its resources.

## Acceptance criteria

AC1 Given `tauri.web.json`, then it builds the web app (`pnpm --filter @letsdubit/web bundle`) before the desktop frontend, and bundles `client/web/dist` as `web` in the resources, where `local_server::web_dir` looks for `web/index.html`.
AC2 Given the desktop `build` script (Windows release) and the macOS and Linux release builds, then each adds `tauri.web.json`; THIRD-PARTY.txt stays in the Windows resources (the configs merge, so both use the map form).
AC3 Given Desktop release, then every runner has the `wasm32-unknown-unknown` target and wasm-bindgen-cli at the version in Cargo.lock, so the web build can run.
AC4 Given the base `tauri.conf.json`, then it doesn't bundle the web app, so `cargo test` and `tauri dev` work without it.
AC5 Given the Docker desktop build (tools/build-desktop), then its Linux and Windows builds add `tauri.web.json` and have the WebAssembly target, wasm-bindgen-cli and the web package installed.

## In scope

`client/desktop/src-tauri/tauri.web.json`, `tauri.sidecars.json`, desktop `build` script, Desktop release workflow, Docker desktop build, README, tests.

## Deferred to backlog

Nothing.

## Modules touched (rough)

client/desktop, .github/workflows/desktop-release.yml, README.md, tests/deploy.
