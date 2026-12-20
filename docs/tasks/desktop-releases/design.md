# Design: Desktop builds on every push to main and dev (DUB-34)

Who: players and hosts who want the desktop app without building it; Jakub, who hands out the link.
Problem: "Can you also make it deploy executables to main for all the platforms?" (Jakub, 18 Dec). Then (18 Dec): "make sure they are built with default online server pointing to our server (depending on the branch dev or play .letsdubit.pl". Today the installers only come from `tools/build-desktop.*` (Linux and Windows, in Docker) and a Mac build needs a Mac.

## Flows

1. Jakub merges into `main` or `dev`. CI runs as today.
2. When CI passes on that push, the Desktop release workflow builds the app on GitHub's own runners, one per platform, with that branch's server baked in as the default Online relay and "Copy browser link" base: `wss://play.letsdubit.pl/relay` and `https://play.letsdubit.pl` for main, `dev.letsdubit.pl` for dev (the servers DUB-33 deploys):
   - Windows x64: NSIS setup `.exe`, with yt-dlp, Deno and FFmpeg inside (the same `pnpm sidecars` step as a local build).
   - macOS: one universal `.dmg` (Apple Silicon and Intel), ad-hoc signed.
   - Linux x64: `.AppImage` and `.deb`, built on Ubuntu 22.04 so older distributions can run them.
3. Once all three builds pass, the workflow replaces the branch's GitHub Release with the new files, under fixed names: `desktop-latest`, marked Latest, for main; the pre-release `desktop-dev` for dev. The release notes name the commit and the server.
4. Anyone downloads from the repository's Releases page, or from a fixed link that always gives the newest build: `https://github.com/thezlodziej/letsdubit/releases/latest/download/<file>` (main) or `…/releases/download/desktop-dev/<file>` (dev).
5. The app's Online relay field starts with the baked-in server (the lobby already fills an empty relay with the build's default). A `defaults.json` beside the app still overrides it; Settings and the lobby can change it.

Fixed file names:

| Platform | File |
| --- | --- |
| Windows x64 | `letsdubit-windows-x64-setup.exe` |
| macOS (universal) | `letsdubit-macos-universal.dmg` |
| Linux x64 | `letsdubit-linux-x86_64.AppImage`, `letsdubit-linux-amd64.deb` |

Edge flows:
- CI fails on main: nothing is built or published.
- One platform fails to build: nothing is published; the previous release stays.
- Two pushes to the same branch close together: the runs queue (no cancel), so the newer push publishes last. main and dev don't wait for each other.
- A pull request from a fork whose branch is called `main`: the workflow only follows CI runs of pushes in this repository, as Publish does.
- Run by hand (Actions → Desktop release → Run workflow) on main or dev to republish.

## Screens and states

None in the app. The Releases page shows `desktop-latest` and `desktop-dev`, four files each.

## What it touches

- `.github/workflows/desktop-release.yml` (new).
- README: where to download the app, and the first-run warnings.
- `client/desktop/src-tauri/src/local_server.rs`: `defaults_relay` falls back to `LETSDUBIT_RELAY_URL` set at build time when there's no `defaults.json` (that file sits beside the exe, which an AppImage or a macOS .app can't easily hold).

## Processors

whisper.cpp tunes itself to the processor it's built on. GitHub's has AVX-512, so the installed app crashed (illegal instruction) on Jakub's i5-12600K when it started writing down the words (20 Dec). `.cargo/config.toml` sets `GGML_NATIVE = "OFF"`: the app runs on every x64 processor with AVX2 (Intel from 2013, AMD from 2015), and the release build stops if whisper.cpp was built otherwise.

## Known limits (no certificates)

- Windows: SmartScreen says "Windows protected your PC" on first run (More info → Run anyway). Fix: a code-signing certificate.
- macOS: the app is ad-hoc signed, not notarized. Gatekeeper blocks the first open; System Settings → Privacy & Security → Open Anyway (or `xattr -cr "/Applications/Let’s dub it!.app"`). Fix: an Apple Developer ID ($99 a year) and notarization.
- macOS and Linux have no bundled yt-dlp, Deno or FFmpeg (`scripts/sidecars.mjs` is Windows x64 only); the app uses the copies on PATH, so YouTube import and export need them installed. A macOS app opened from Finder doesn't see Homebrew's PATH. Fix: extend sidecars to those platforms (a follow-up task).

## Open questions

- One rolling release, or one release per push? Rolling `desktop-latest` (fixed links, no pile of releases; the version stays 0.1.0). Assumed; Jakub can change it.
