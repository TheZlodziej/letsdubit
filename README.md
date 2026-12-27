# Let's dub it!

A party game where friends dub a video together: the host loads a video, the app finds the lines and characters, and each player records the characters they were given.

Rust core, Tauri 2 desktop app (host and players), browser client (players only), relay server in Docker.

## Folders

| Folder | What lives there |
| --- | --- |
| `client/core` | Domain and interfaces (ports). Standard library only |
| `client/adapters` | One folder per library, each implements one port |
| `client/ui` | React UI shared by desktop and browser |
| `client/desktop`, `client/web` | Composition roots: pick adapters, start the app |
| `server/` | Relay server |
| `shared/` | Libraries both client and server use. Standard library only |
| `tests/` | Architecture, UI and end-to-end tests, fixtures |
| `deploy/` | Docker Compose files and the desktop build image |
| `tools/` | Scripts |
| `docs/` | Task records ([tasks.md](docs/tasks/tasks.md)) |

## Run

Requirements: Rust (stable), Node 22, pnpm 8+, Docker. On Linux, the [Tauri system packages](https://v2.tauri.app/start/prerequisites/).

```
pnpm install
pnpm dev:desktop     # desktop app
pnpm dev:web         # browser player at http://localhost:5173
pnpm test            # all Rust and UI tests
pnpm test:e2e        # Docker-based end-to-end tests (slow)
```

### Web client in Docker

```
cd deploy/web
cp .env.example .env     # optional: set LETSDUBIT_WEB_PORT (default 8080)
docker compose up -d --build
```

Stop and remove it with `docker compose down --rmi local`.

### Relay server in Docker

```
cd deploy/server
cp .env.example .env     # optional: set LETSDUBIT_RELAY_PORT (default 7777)
docker compose up -d --build
```

Full server guide (requirements, ports, HTTPS, changing ports): [docs/server-setup.md](docs/server-setup.md).

### Download the desktop app

Every push to `main` that passes CI builds the app and replaces the [`desktop-latest` release](https://github.com/thezlodziej/letsdubit/releases/tag/desktop-latest), whose default Online server is `wss://play.letsdubit.pl/relay`. These links always give the newest build:

| Platform | File |
| --- | --- |
| Windows x64 | [letsdubit-windows-x64-setup.exe](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-windows-x64-setup.exe) (yt-dlp, Deno and FFmpeg included) |
| macOS, Apple Silicon | [letsdubit-macos-apple-silicon.dmg](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-macos-apple-silicon.dmg) (yt-dlp, Deno and FFmpeg included) |
| macOS, Intel | [letsdubit-macos-intel.dmg](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-macos-intel.dmg) (yt-dlp, Deno and FFmpeg included) |
| Linux x64 | [letsdubit-linux-x86_64.AppImage](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-linux-x86_64.AppImage) or [letsdubit-linux-amd64.deb](https://github.com/thezlodziej/letsdubit/releases/latest/download/letsdubit-linux-amd64.deb) |

On a Mac, the Apple menu, About This Mac shows which file to take: **Chip** with an Apple M-something is Apple Silicon, **Processor** with Intel is Intel.

The macOS build needs macOS 11 (Big Sur) or newer, and macOS 12 (Monterey) or newer to make projects and export (yt-dlp's Deno and FFmpeg need it). The builds are not code-signed, so the first start asks once:

- Windows: SmartScreen says "Windows protected your PC". Click More info, then Run anyway.
- macOS: open the app once, then System Settings, Privacy & Security, Open Anyway (or run `xattr -cr "/Applications/Let’s dub it!.app"`).
- Linux: `chmod +x letsdubit-linux-x86_64.AppImage` before running it, or `sudo apt install ./letsdubit-linux-amd64.deb`.

On Linux, yt-dlp, Deno and FFmpeg are not bundled yet: install them for New project from a YouTube link and Export. The `.deb` needs `gstreamer1.0-libav` to play videos: `apt` installs it with the app, but an update from inside the app doesn't, so with an older version run `sudo apt install gstreamer1.0-libav` once. The AppImage has it inside.

Pushes to `dev` do the same into the pre-release [`desktop-dev`](https://github.com/thezlodziej/letsdubit/releases/tag/desktop-dev) (same file names, `releases/download/desktop-dev/<file>`), with `wss://dev.letsdubit.pl/relay` as the Online server.

A build's default Online server comes from `LETSDUBIT_RELAY_URL` at build time; a `defaults.json` next to the app (`{ "relayUrl": "wss://…" }`) overrides it, and Settings or the lobby can change it. Without the variable, the build uses its branch's server: `wss://play.letsdubit.pl/relay` on `main`, `wss://dev.letsdubit.pl/relay` on any other branch (`build.rs`). `LETSDUBIT_WEB_URL`, the browser link base, works the same way. A build without git, such as the Docker one, has no default.

### Updates

The app checks its own release when it starts (a `main` build asks `desktop-latest`, a `dev` build asks `desktop-dev`). If there's a newer version, an **Update available** dialog offers **Update and restart**: the app downloads it, checks its signature, installs it and starts again. Later asks again on the next start. The dialog also links to the release page, to download the new version by hand instead (or after a failed update). It never asks during a party, a recording, or while something is being edited.

The dialog also shows what's new: everything above "Version …, built from …" in the release's description on GitHub. It starts as the `## What's new` section of the pull request merged into the branch, written for players; without that section there is none. To write or change it later, edit the release on GitHub: the app shows the new text the next time it starts. Formatting is kept simple: links become plain words, and pictures and HTML are left out.

| Installed from | Updates with |
| --- | --- |
| Windows setup `.exe` | the new setup, in a small progress window |
| macOS `.dmg` | `letsdubit-macos-apple-silicon.app.tar.gz` or `letsdubit-macos-intel.app.tar.gz`, for the Mac's processor, replacing the app |
| Linux `.AppImage` | the new AppImage, replacing the file |
| Linux `.deb` | the new `.deb` (asks for your password, `pkexec dpkg -i`) |

Each run of Desktop release numbers its builds `0.1.<run number>`, and the release also holds `latest.json` (the version, and each platform's file and signature). Builds from before in-app updates (0.1.0) need one more download by hand. Builds made without the key (local builds, `pnpm dev:desktop`) never ask.

Setting up the updater key (once; it's free and separate from OS code signing):

1. `pnpm --filter @letsdubit/desktop exec tauri signer generate -w ../../.keys/letsdubit-updater.key` and choose a password. It goes in `.keys/`, which git and Docker ignore. Keep a second copy of the private key somewhere safe: losing it means installed apps can't update any more, and a new key needs one more manual download.
2. In GitHub, Settings, Secrets and variables, Actions: add the secrets `TAURI_SIGNING_PRIVATE_KEY` (the contents of `letsdubit-updater.key`) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and on the Variables tab the variable `TAURI_UPDATER_PUBKEY` (the contents of `letsdubit-updater.key.pub`).
3. The next push to `main` or `dev` publishes signed builds and `latest.json`. Until the key is there, releases are made as before, without updates.

### Build the desktop app (Docker only)

Windows (PowerShell): `./tools/build-desktop.ps1 [-Linux] [-Windows]`
Linux: `tools/build-desktop.sh [--linux] [--windows]`

`-WebUrl` / `--web-url` sets the default for "Copy browser link" (users can change it on Host a party, Browser link base) (your web client, e.g. `https://dub.example.net`). Without it, links use the relay's server when the relay address ends in `/relay`.

Every installer also carries the web app, so Local server's Web app switch works on an installed app: the build runs `pnpm --filter @letsdubit/web bundle` first (`tauri.web.json`), which needs the `wasm32-unknown-unknown` Rust target and `wasm-bindgen-cli` 0.2.130 (the Docker build and Desktop release install both).

No OS flag builds both. Installers land in `dist/desktop/linux/` (AppImage, .deb) and `dist/desktop/windows/` (NSIS setup .exe). The build leaves no container or image behind; Docker keeps a build cache so the next build is faster (`docker builder prune` clears it). macOS builds need a Mac.

## Branches

`main` is production, `dev` is development. Every task works on `feat/DUB-<n>-<slug>` from `dev`. No other branch names are pushed (a fix can use `fix/DUB-<n>-<slug>`).
