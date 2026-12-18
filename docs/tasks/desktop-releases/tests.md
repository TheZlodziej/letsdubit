# Tests: Desktop builds on every push to main (DUB-34)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | follows CI on main only; builds only for successful CI pushes to main in this repository (or a manual run on main); three runners; checks out the commit CI checked; runs queue | tests/deploy/desktop-release.test.ts |
| AC2 | Windows runs the desktop package's `build` script (sidecars + `tauri.sidecars.json`) with `--bundles nsis` | tests/deploy/desktop-release.test.ts |
| AC3 | macOS: `universal-apple-darwin`, both Rust targets, dmg, `APPLE_SIGNING_IDENTITY=-`; Linux: Ubuntu 22.04, Tauri packages, AppImage and deb | tests/deploy/desktop-release.test.ts |
| AC4 | the four fixed file names; release needs build; delete with `--cleanup-tag` before create; `--target "$SHA"`, `--latest`; `contents: write` | tests/deploy/desktop-release.test.ts |
| AC5 | README has the fixed links and the SmartScreen and Gatekeeper steps | tests/deploy/desktop-release.test.ts |

The workflow is also checked with actionlint 1.7.7. The builds themselves only run on GitHub's runners (GP1).
