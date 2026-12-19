# Plan: Bundle the web app in the desktop installers (DUB-44)

| Module | Change |
| --- | --- |
| client/desktop/src-tauri/tauri.web.json | New. `build.beforeBuildCommand`: `pnpm --filter @letsdubit/web bundle && pnpm build:frontend`; `bundle.resources`: `{ "../../web/dist": "web" }` |
| client/desktop/src-tauri/tauri.sidecars.json | resources as a map (`THIRD-PARTY.txt` → `THIRD-PARTY.txt`), so it merges with tauri.web.json's instead of being replaced |
| client/desktop/package.json | `build` adds `--config src-tauri/tauri.web.json` |
| .github/workflows/desktop-release.yml | `wasm32-unknown-unknown` in every runner's targets; install wasm-bindgen-cli 0.2.130 (taiki-e/install-action); macOS and Linux builds add `--config src-tauri/tauri.web.json` |
| deploy/desktop-build/Dockerfile | both toolchains: `wasm32-unknown-unknown`, wasm-bindgen-cli 0.2.130; install the web package; both builds add `tauri.web.json` |
| README.md | building the desktop app needs the wasm tools, like the web app |
| tests/deploy/bundled-web.test.ts | New |

Deviations:
- Branch is `claude/project-thread-8wo7jt` (this session can only push there), not `feat/DUB-44-bundled-web`.
- Gates G1 and G2 skipped on Jakub's word ("Do them now"): one pass, merged into dev once CI is green.
