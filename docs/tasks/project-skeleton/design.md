# Project skeleton

Who: developers first; host and player only see an empty branded window.
Problem: there is no code yet. Every later task needs one place to add domain logic, an adapter or a screen, with the "libraries only behind interfaces" rule already enforced, so the first feature task can start on its own feature.

## Flows

1. A developer clones the repo on Windows, macOS or Linux, installs the toolchain from the README and runs one command for the desktop app. A window opens with the Let's dub it! wordmark on the app background, in light or dark to match the OS.
2. The same developer runs one command for the browser player. The same screen opens in a browser tab, from the same UI code.
3. Someone with only Docker installed starts the web client with one Docker Compose command and opens it in a browser on a port they can change in one place.
4. A developer with only Docker, on Windows or Linux, runs the build script with -Linux, -Windows or both. The desktop app is built inside Docker, and only the finished installers land in dist/desktop/<os>/. Nothing else is left behind: no containers, no intermediate images, no temporary files.
5. The developer runs one command for all tests. It passes on a clean checkout.
6. A developer adds a third-party library to the client core or a shared library. The tests fail and say which rule broke.
7. A push to the remote (once there is one) runs the same tests on Windows, macOS and Linux.

Edge flows:
- Missing toolchain piece (no Rust, no pnpm, no Docker): the README lists versions; the command fails with the tool's own message. No custom checks.
- The chosen web port is taken: Compose fails with its own message; the README says how to change the port.
- OS in light vs dark mode: the window follows it.

## Screens and states

| Screen | Design sheet | States |
| --- | --- | --- |
| Placeholder start screen: wordmark centred on the app background | Brand artboard (wordmark "On light" / "On dark"), colour tokens and Geist font from the same sheet | Light, dark. No loading or error state: there is nothing to load. |

No new components, colours, icons or font sizes. The token set is taken from the sheet as-is.

## What it touches

- Project data: none.
- Network messages: none.
- Adapters: none yet. The interface folders exist but are empty; the first feature that needs a port adds it with its adapter and fake.
- Platform specifics: the desktop window and build script on all three OSes; line endings kept as LF on Windows so diffs stay clean.
- Providers: the desktop shell, the UI build tool and the static web server in the web client image. They sit only in composition roots and deploy files, never in the client core or shared libraries.

## Folder layout

Approved by Jakub on 2026-12-13: `client/` (core, adapters, ui, desktop, web), `server/` (relay), `shared/` (libraries both use, no third-party libraries), `tests/` (contract, integration, e2e, fixtures), `deploy/` (one compose per runnable part), `tools/`, `docs/`. Unit tests sit inside each Rust file; everything that crosses modules goes in `tests/`. Folders are created only when a task needs them.

## Non-goals

- Relay server, its Docker Compose file and the server setup guide: task DUB-2, so the compose file has a real server to run.
- HTTPS for the web client: comes with the relay compose and Caddy in DUB-2. On localhost, browsers allow the microphone over plain HTTP.
- WebAssembly player core: arrives with the first player feature.
- Any real screen from the design sheet besides the wordmark.
- macOS build: Docker cannot produce one; it needs a Mac or a macOS CI runner later.
- MSI installers, signing, release builds.

## Open questions

- None blocking. CI config is written now but only runs once a remote exists (Jakub: no remote yet, 2026-12-13).
- Decided: React for the UI (Jakub chose React or Vue, 2026-12-13; React picked for Tauri and test-tool examples).
