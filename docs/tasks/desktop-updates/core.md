# Core: Update the desktop app from inside the app (DUB-37)

Core sentence: On start, the desktop app finds a newer build on its own release, offers it in an Update available dialog, and on Update and restart downloads it, checks its signature, installs it and restarts.

## Acceptance criteria

AC1 Given a release run with the updater secrets, then every build has version `0.1.<run number>`, the updater key, its release's `latest.json` address (`desktop-latest` for main, `desktop-dev` for dev) and signed update files; without the secrets it builds and publishes as before, with no update address.
AC2 Given the signed files, when the release job runs, then the release also holds the update files and a `latest.json` with that version and, for `windows-x86_64`, `darwin-aarch64`, `darwin-x86_64`, `linux-x86_64` (AppImage) and `linux-x86_64-deb`, the file's URL on that release and its signature; a platform without a signature is left out.
AC3 Given the app started with a profile, when the check finds a newer version, then the Update available dialog names the new and the current version; when there's none, or the check fails, nothing shows.
AC4 Given the dialog, when Later is clicked, then it closes and nothing is downloaded; when Update and restart is clicked, then install runs and the dialog shows the percent, then the error with Close if install fails.
AC5 Given a party, Record, the editor or unsaved Settings on screen, then the dialog waits and opens once none is.
AC6 Given the Rust side, then `update_check` answers no update when the build has no update address, and download progress is reported as a whole percent.
AC8 Given the dialog, then it links to its release's page (offer and error), which opens in the browser; the page comes only from a GitHub release address, and without one the dialog names no page (Jakub, 19 Dec).
AC7 Given the architecture rules, then only `client/desktop` uses the updater plugin and the UI reaches it only through `UpdatesPort`.

## In scope

Workflow, manifest script, updater plugin in the desktop root, two commands, `UpdatesPort`, the dialog, README, tests.

## Deferred to backlog

Check for updates in Settings, version shown in Settings, release notes, OS code signing, rpm.

## Modules touched (rough)

.github/workflows, scripts, client/desktop (src-tauri), client/ui (ports, adapters/tauri, App, components), README.md, tests/deploy, tests/ui.
