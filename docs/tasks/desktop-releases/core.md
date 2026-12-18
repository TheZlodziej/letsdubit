# Core: Desktop builds on every push to main and dev (DUB-34)

Core sentence: Every push to main or dev that passes CI publishes the desktop app for Windows, macOS and Linux, pointing at that branch's server, as the GitHub Release `desktop-latest` (main) or `desktop-dev` (dev), under fixed file names.

## Acceptance criteria

AC1 Given a push to main or dev in this repository whose CI passed, when Desktop release runs, then it builds on windows, macOS and Linux runners; a CI run that failed, ran on another branch, or wasn't a push in this repository starts nothing.
AC2 Given the Windows build, then it runs the sidecars step and bundles them (the desktop package's `build` script) and produces the NSIS setup.
AC3 Given the macOS build, then it builds `universal-apple-darwin`, ad-hoc signed, as a dmg; the Linux build runs on Ubuntu 22.04 and produces an AppImage and a deb.
AC4 Given all builds passed, when the release job runs, then the branch's release (`desktop-latest`, marked Latest, for main; pre-release `desktop-dev` for dev) is replaced, points at the pushed commit, and has exactly the four fixed file names; if any build failed, it doesn't run.
AC6 Given a build from main (dev), when the app starts with no `defaults.json` beside it, then its default Online relay is `wss://play.letsdubit.pl/relay` (`wss://dev.letsdubit.pl/relay`) and its "Copy browser link" base is `https://play.letsdubit.pl` (`https://dev.letsdubit.pl`); a `defaults.json` relay still wins.
AC5 Given the README, then it says where to download the app and how to get past SmartScreen and Gatekeeper.

## In scope

The workflow, the build-time relay default, README section, tests.

## Deferred to backlog

Code signing (Windows certificate, Apple Developer ID and notarization); sidecars for macOS and Linux; Windows and Linux ARM64 builds; in-app update checks (Tauri updater); versioned releases.

## Modules touched (rough)

.github/workflows, client/desktop (local_server.rs), README.md, tests/deploy.
