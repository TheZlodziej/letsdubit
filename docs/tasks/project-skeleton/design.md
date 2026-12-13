# Project skeleton

Who: developers first; host and player only see an empty branded window.
Problem: there is no code yet. Every later task needs one place to add domain logic, an adapter or a screen, with the "libraries only behind interfaces" rule already enforced, so the first feature task can start on its own feature.

## Flows

1. A developer clones the repo on Windows, macOS or Linux, installs the toolchain from the README and runs one command for the desktop app. A window opens with the DubParty wordmark on the app background, in light or dark to match the OS.
2. The same developer runs one command for the browser player. The same screen opens in a browser tab, from the same UI code.
3. The developer runs one command for all tests. It passes on a clean checkout.
4. A developer adds a third-party library to the domain code. The tests fail and say which rule broke.
5. A push to the remote (once there is one) runs the same tests on Windows, macOS and Linux.

Edge flows:
- Missing toolchain piece (no Rust, no pnpm): the README lists versions; the command fails with the tool's own message. No custom checks.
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
- Platform specifics: the desktop window on all three OSes; line endings kept as LF on Windows so diffs stay clean.
- Providers: the desktop shell and the UI build tool, both already chosen in the stack doc. They sit only in the composition roots, not in domain code.

## Non-goals

- Relay server, Docker images and server setup guide: arrive with the first relay task (M2), when there is something to run.
- WebAssembly player core: arrives with the first player feature.
- Any real screen from the design sheet besides the wordmark.
- Installers, signing, release builds.

## Open questions

- None blocking. CI config is written now but only runs once a remote exists (Jakub: no remote yet, 2026-12-13).
- Decided: React for the UI (Jakub chose React or Vue, 2026-12-13; React picked for Tauri and test-tool examples).
