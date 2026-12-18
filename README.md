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

### Build the desktop app (Docker only)

Windows (PowerShell): `./tools/build-desktop.ps1 [-Linux] [-Windows]`
Linux: `tools/build-desktop.sh [--linux] [--windows]`

`-WebUrl` / `--web-url` sets the default for "Copy browser link" (users can change it in Settings, Browser link base) (your web client, e.g. `https://dub.example.net`). Without it, links use the relay's server when the relay address ends in `/relay`; debug builds (`pnpm dev:desktop`) use `http://localhost:8080`.

No OS flag builds both. Installers land in `dist/desktop/linux/` (AppImage, .deb) and `dist/desktop/windows/` (NSIS setup .exe). The build leaves no container or image behind; Docker keeps a build cache so the next build is faster (`docker builder prune` clears it). macOS builds need a Mac.

## Branches

`main` is production, `dev` is development. Every task works on `feat/DUB-<n>-<slug>` from `dev`.
