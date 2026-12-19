# Design: Update the desktop app from inside the app (DUB-37)

Who: everyone using the desktop app (hosts and desktop players).
Problem: "How can we implement updating through the app so the user doesn't have to download it again?" (Jakub, 18 Dec). Today every new build (DUB-34) means downloading and installing the app again by hand.

## Flows

1. Jakub merges into `main` or `dev`; CI passes; Desktop release builds the app as today, now with a version that goes up every run (`0.1.<run number>`), and signs the update files with the updater key (a free key pair made once with `tauri signer generate`, not an OS certificate).
2. The release (`desktop-latest` or `desktop-dev`) also gets the update files and a `latest.json` naming the version and, per platform, the file and its signature.
3. A user starts the app. After the setup wizard (never during it), the app asks its own release's `latest.json` whether there's a newer version: a main build asks `desktop-latest`, a dev build asks `desktop-dev`.
4. If there is, a dialog opens: **Update available** · "Let's dub it! 0.1.58 is out (you have 0.1.52). The app restarts to finish." Then "Or download it from the release page.", where *release page* opens the release (`…/releases/tag/desktop-latest` or `desktop-dev`) in the browser (Jakub, 19 Dec: "Can macos and linux users at least get a notification that there is a new version and they can install it from *this* link"). Buttons: **Later** and **Update and restart** (primary, focused).
5. Update and restart: the dialog shows "Downloading… 42%"; the app downloads the file, checks its signature against the key built into the app, installs it and restarts into the new version (Windows: the installer's small progress window, then the app starts again).
6. Later: the dialog closes; the next start asks again.

Per platform:

| Installed from | Updates with | Notes |
| --- | --- | --- |
| Windows setup `.exe` | the new setup `.exe`, passive mode | |
| macOS `.dmg` (the app in Applications) | `.app.tar.gz`, replaces the app | universal: one file for Apple Silicon and Intel |
| Linux `.AppImage` | the new `.AppImage`, replaces the file | |
| Linux `.deb` | the new `.deb`, through `pkexec dpkg -i` | asks for the user's password |

Edge flows:
- No network, GitHub down, or the release is being replaced (it's deleted and created again): no dialog, nothing shown; the next start tries again.
- Signature doesn't match (file tampered or signed with another key): nothing is installed; the dialog says "Couldn't update: <reason>. Download it from the release page instead." with **Close**.
- Download fails midway: the same error; the app keeps running the old version.
- A party, a recording, the editor or Settings with unsaved changes when the answer arrives: the dialog waits until none of these is on screen, so an update never cuts a party or loses edits.
- A build made without the updater key (local `tools/build-desktop`, `pnpm dev:desktop`, or CI before the secrets exist): it has no update address, so it never asks; releases are published as today, without `latest.json`.
- Builds released before this task (0.1.0, no updater) can't update themselves: those users download once more.

## Screens and states

One new dialog, built from the sheet's existing dialog (the same `.overlay`/`.dialog` as Leave without saving, Close the lobby): title, one paragraph, two buttons. States: offer (Later / Update and restart), downloading (percent, buttons off), error (message, Close). No new colours, icons or fonts: no sheet change needed.

## What it touches

- Project data, network messages: none.
- Providers: the Tauri updater plugin (`tauri-plugin-updater`), only in the desktop composition root (`client/desktop/src-tauri`), behind two commands. The UI gets a new port, `UpdatesPort { check(), install(progress) }`, answered by the Tauri adapter; the browser build has none.
- `tauri.conf.json`: the updater plugin with no address and no key; the release build adds both, the version and `createUpdaterArtifacts` through a generated config.
- `.github/workflows/desktop-release.yml`: version, signing, update files, `latest.json` (made by `scripts/updater-manifest.mjs`).
- GitHub settings (Jakub, once): secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, variable `TAURI_UPDATER_PUBKEY`.
- README: how updates work and how to set the key up.

## Non-goals

- A "Check for updates" button or a version line in Settings (backlog).
- Release notes in the dialog, background downloads, auto-install without asking.
- OS code signing (Jakub: not needed).

## Open questions

- Version scheme: `0.1.<run number>` of the Desktop release workflow, shared by main and dev so it only goes up. Assumed; Jakub can change the `0.1` by hand.
