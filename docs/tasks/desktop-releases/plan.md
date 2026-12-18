# Plan: Desktop builds on every push to main (DUB-34)

| Module | Change |
| --- | --- |
| .github/workflows/desktop-release.yml | New. After CI succeeds on a push to main (this repository only), or by hand on main: build on `windows-latest` (desktop `build` script, NSIS, sidecars), `macos-latest` (universal dmg, ad-hoc signed), `ubuntu-22.04` (AppImage, deb); rename to fixed names; upload as artifacts. Then one job deletes `desktop-latest` (and its tag) and creates it again at the commit, marked Latest |
| README.md | "Download the desktop app": fixed links, first-run steps for unsigned builds, sidecars on macOS and Linux, `LETSDUBIT_WEB_URL` variable |
| tests/deploy | desktop-release.test.ts reads the workflow and README |

Deviations:
- Branch is `claude/project-thread-0km9hq` (this session can only push there), not `feat/DUB-34-desktop-releases`.
- Unsigned builds: Jakub said on 18 Dec he doesn't need certificates.
