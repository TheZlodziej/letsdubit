# DUB-90: YouTube links work in the macOS app

Jakub, 23 Dec: "on macos, when I paste YouTube link: yt-dlp is missing. Run `pnpm sidecars`, or install yt-dlp, then try again."

## Why it happened

Only the Windows app ships yt-dlp, Deno and FFmpeg; `pnpm sidecars` did nothing on a Mac. The macOS app looked for them on
PATH, and an app opened from Finder doesn't see what Homebrew installed. Making a project from a file and Export need
FFmpeg, so they failed too.

## What changes

- The macOS app has yt-dlp, Deno and FFmpeg inside, for Apple Silicon and Intel. The download grows from 32 MB to
  roughly 250 MB (Windows: 153 MB), and so does each update.
- `pnpm sidecars` fetches them on a Mac too (only for its own processor), and a dev build uses that yt-dlp and Deno.
  FFmpeg still comes from PATH in a dev build, as on Windows.
- The message says "yt-dlp is missing. Install it, then try again.": only Linux can still show it.

## How

- `scripts/sidecars.mjs`: macOS sources; `--universal` fetches both processors' programs and joins them with `lipo`.
- FFmpeg for macOS is the Jellyfin project's build. BtbN has none for macOS, and this one has what the app needs (x264,
  AV1 decoding, https) and runs on macOS 12. It is GPL 3, a separate program next to the app; THIRD-PARTY.txt names it,
  its licence and its source.
- Tauri signs the programs with the app's entitlements and the hardened runtime. Deno needs `allow-jit` and
  `allow-unsigned-executable-memory`; yt-dlp, which unpacks its own libraries, needs `disable-library-validation`.
- The app runs its own copy of yt-dlp, so that it can update itself. The copy leaves out macOS's mark of a downloaded
  file: macOS refuses a marked program outside the app.

## Tests

- `tests/deploy/desktop-release.test.ts`: the macOS build fetches and bundles the programs, with the entitlements.
- `main.rs`: a copied program runs and isn't marked as downloaded (macOS CI).
- The Desktop release workflow runs all four programs out of the built app with Finder's PATH, before it publishes.

## Gameplay test

On a Mac without Homebrew's yt-dlp, Deno and FFmpeg: install the new build, open it from Finder, paste a YouTube link in
New project. The preview shows, the download finishes, and the project opens. Then Export a dub.
