# Core: Desktop builds on every push to main (DUB-34)

Core sentence: Every push to main that passes CI publishes the desktop app for Windows, macOS and Linux as the GitHub Release `desktop-latest`, under fixed file names.

## Acceptance criteria

AC1 Given a push to main in this repository whose CI passed, when Desktop release runs, then it builds on windows, macOS and Linux runners; a CI run that failed, ran on another branch, or wasn't a push in this repository starts nothing.
AC2 Given the Windows build, then it runs the sidecars step and bundles them (the desktop package's `build` script) and produces the NSIS setup.
AC3 Given the macOS build, then it builds `universal-apple-darwin`, ad-hoc signed, as a dmg; the Linux build runs on Ubuntu 22.04 and produces an AppImage and a deb.
AC4 Given all builds passed, when the release job runs, then `desktop-latest` is replaced, points at the pushed commit, is marked Latest, and has exactly the four fixed file names; if any build failed, it doesn't run.
AC5 Given the README, then it says where to download the app and how to get past SmartScreen and Gatekeeper.

## In scope

The workflow, README section, tests that read the workflow.

## Deferred to backlog

Code signing (Windows certificate, Apple Developer ID and notarization); sidecars for macOS and Linux; Windows and Linux ARM64 builds; in-app update checks (Tauri updater); versioned releases.

## Modules touched (rough)

.github/workflows, README.md, tests/deploy.
