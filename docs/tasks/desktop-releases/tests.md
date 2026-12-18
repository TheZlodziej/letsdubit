# Tests: Desktop builds on every push to main and dev (DUB-34)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | follows CI on main and dev; builds only for successful CI pushes to main or dev in this repository (or a manual run there); three runners; checks out the commit CI checked; runs queue per branch | tests/deploy/desktop-release.test.ts |
| AC2 | Windows runs the desktop package's `build` script (sidecars + `tauri.sidecars.json`) with `--bundles nsis` | tests/deploy/desktop-release.test.ts |
| AC3 | macOS: `universal-apple-darwin`, both Rust targets, dmg, `APPLE_SIGNING_IDENTITY=-`; Linux: Ubuntu 22.04, Tauri packages, AppImage and deb | tests/deploy/desktop-release.test.ts |
| AC4 | the four fixed file names; release needs build; main → `desktop-latest` `--latest`, dev → `desktop-dev` `--prerelease --latest=false`; delete with `--cleanup-tag` before create; `--target "$SHA"`; `contents: write` | tests/deploy/desktop-release.test.ts |
| AC6 | `LETSDUBIT_RELAY_URL` / `LETSDUBIT_WEB_URL` per branch in the workflow | tests/deploy/desktop-release.test.ts |
| AC6 | `online_relay`: build's relay without `defaults.json` (missing, `{}`, empty, not JSON); `defaults.json` wins | client/desktop/src-tauri/src/local_server.rs (inline) |
| AC5 | README has the fixed links and the SmartScreen and Gatekeeper steps | tests/deploy/desktop-release.test.ts |

The workflow is also checked with actionlint 1.7.7. The builds themselves only run on GitHub's runners (GP1).
