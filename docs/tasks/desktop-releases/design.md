# Design: Desktop builds on every push to main (DUB-34)

Who: players and hosts who want the desktop app without building it; Jakub, who hands out the link.
Problem: "Can you also make it deploy executables to main for all the platforms?" (Jakub, 18 Dec). Today the installers only come from `tools/build-desktop.*` (Linux and Windows, in Docker) and a Mac build needs a Mac.

## Flows

1. Jakub merges into `main`. CI runs as today.
2. When CI passes on that push, the Desktop release workflow builds the app on GitHub's own runners, one per platform:
   - Windows x64: NSIS setup `.exe`, with yt-dlp, Deno and FFmpeg inside (the same `pnpm sidecars` step as a local build).
   - macOS: one universal `.dmg` (Apple Silicon and Intel), ad-hoc signed.
   - Linux x64: `.AppImage` and `.deb`, built on Ubuntu 22.04 so older distributions can run them.
3. Once all three builds pass, the workflow replaces the GitHub Release `desktop-latest` with the new files, under fixed names, and marks it Latest. The release notes name the commit.
4. Anyone downloads from the repository's Releases page, or from a fixed link that always gives the newest build: `https://github.com/thezlodziej/letsdubit/releases/latest/download/<file>`.

Fixed file names:

| Platform | File |
| --- | --- |
| Windows x64 | `letsdubit-windows-x64-setup.exe` |
| macOS (universal) | `letsdubit-macos-universal.dmg` |
| Linux x64 | `letsdubit-linux-x86_64.AppImage`, `letsdubit-linux-amd64.deb` |

Edge flows:
- CI fails on main: nothing is built or published.
- One platform fails to build: nothing is published; the previous release stays.
- Two pushes close together: the runs queue (no cancel), so the newer push publishes last.
- A pull request from a fork whose branch is called `main`: the workflow only follows CI runs of pushes in this repository, as Publish does.
- `dev` pushes: not published (Jakub asked for main).
- Run by hand (Actions → Desktop release → Run workflow) on main to republish.
- Repository variable `LETSDUBIT_WEB_URL` (optional): the default "Copy browser link" base baked into the builds, as `--web-url` does for local builds.

## Screens and states

None in the app. The Releases page shows one release, `desktop-latest`, with four files.

## What it touches

- `.github/workflows/desktop-release.yml` (new).
- README: where to download the app, and the first-run warnings.
- No app code.

## Known limits (no certificates)

- Windows: SmartScreen says "Windows protected your PC" on first run (More info → Run anyway). Fix: a code-signing certificate.
- macOS: the app is ad-hoc signed, not notarized. Gatekeeper blocks the first open; System Settings → Privacy & Security → Open Anyway (or `xattr -cr "/Applications/Let’s dub it!.app"`). Fix: an Apple Developer ID ($99 a year) and notarization.
- macOS and Linux have no bundled yt-dlp, Deno or FFmpeg (`scripts/sidecars.mjs` is Windows x64 only); the app uses the copies on PATH, so YouTube import and export need them installed. A macOS app opened from Finder doesn't see Homebrew's PATH. Fix: extend sidecars to those platforms (a follow-up task).

## Open questions

- One rolling release, or one release per push? Rolling `desktop-latest` (fixed links, no pile of releases; the version stays 0.1.0). Assumed; Jakub can change it.
