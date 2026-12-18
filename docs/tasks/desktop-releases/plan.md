# Plan: Desktop builds on every push to main (DUB-34)

| Module | Change |
| --- | --- |
| .github/workflows/desktop-release.yml | New. After CI succeeds on a push to main or dev (this repository only), or by hand there, with `LETSDUBIT_RELAY_URL`/`LETSDUBIT_WEB_URL` set to play.letsdubit.pl (main) or dev.letsdubit.pl (dev): build on `windows-latest` (desktop `build` script, NSIS, sidecars), `macos-latest` (universal dmg, ad-hoc signed), `ubuntu-22.04` (AppImage, deb); rename to fixed names; upload as artifacts. Then one job deletes the branch's release (and its tag) and creates it again at the commit: `desktop-latest` marked Latest, or pre-release `desktop-dev` |
| client/desktop/src-tauri/src/local_server.rs | `defaults_relay`: `defaults.json` relay, else `option_env!("LETSDUBIT_RELAY_URL")`, through a pure `online_relay` with unit tests |
| README.md | "Download the desktop app": fixed links, first-run steps for unsigned builds, sidecars on macOS and Linux, build-time server and `defaults.json` |
| tests/deploy | desktop-release.test.ts reads the workflow and README |

Deviations:
- Branch is `claude/project-thread-0km9hq` (this session can only push there), not `feat/DUB-34-desktop-releases`.
- Unsigned builds: Jakub said on 18 Dec he doesn't need certificates.
