# DUB-198: One Mac file for Apple Silicon and one for Intel

Jakub, 27 Dec, about the 267 MB Mac installer: "Macos intel and macos apple silicon split is what we should do for sure."

## Why it's big

The Mac app has everything twice, for Apple Silicon and for Intel: our app, Deno, FFmpeg and ffprobe (DUB-90).

## What changes

- The release has `letsdubit-macos-apple-silicon.dmg` (150 MB) and `letsdubit-macos-intel.dmg` (156 MB) instead of
  `letsdubit-macos-universal.dmg`. Links to the old name stop working.
- An update is about as small (154 and 158 MB, before 274 MB). An installed universal app updates itself to the file for its own processor.
- The README says which file to take and where the Mac shows its processor.

## How

- The Desktop release workflow builds each on a Mac of its own kind: `macos-latest` (Apple Silicon) and `macos-15-intel`. So
  yt-dlp, Deno, FFmpeg and ffprobe for Intel are started before a release too; before, only the Apple Silicon ones were.
  GitHub has said it will stop offering Intel Macs in 2027.
- `scripts/sidecars.mjs` loses `--universal`: it fetches for the processor it runs on, as it does for a dev build.
- `tauri.macos-intel.json` leaves the ONNX Runtime with Core ML out of the Intel app, which never uses it (DUB-111).
- `latest.json` gives `darwin-aarch64` and `darwin-x86_64` their own files.
- `scripts/check-mac-programs.mjs` fails when a program is for another processor, or for both (yt-dlp is one file for both).

## Not now

In-app downloads for the editing programs (Jakub: "thats for later").

## Tests

`tests/deploy/desktop-release.test.ts` and `tests/deploy/desktop-updates.test.ts`.

## Gameplay test

On an Apple Silicon Mac with the universal app: Update and restart works, and the app is about half the size. On each kind of Mac: install
its dmg, make a project from a YouTube link, export it.
