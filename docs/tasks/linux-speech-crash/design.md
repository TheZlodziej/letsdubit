# DUB-117: The Linux app finds characters and lines without closing

Jakub, 24 Dec: "Start fixing serious ones" (of the bug hunt's findings)

## The bug

The released Linux app, 0.1.140 included, closed whenever it looked for characters and lines: `munmap_chunk(): invalid pointer`, right after the words were written down, as sherpa-onnx loaded its first voice model.

Two libraries are linked into the app. whisper.cpp writes down the words; it's compiled with the app. sherpa-onnx, with ONNX Runtime inside, tells the voices apart; its Linux libraries come ready-made. Theirs were compiled with the old layout of C++ strings, whisper.cpp with the new one. Both use `std::regex`, and part of its code has the same name in both layouts, so the linker keeps one copy: whisper.cpp's. ONNX Runtime then read its strings in the wrong layout and freed memory that wasn't its own.

Windows and macOS have one layout, so they weren't affected.

## What changes

- `.cargo/config.toml` compiles whisper.cpp for 64-bit Intel/AMD Linux with the old layout too. The app only talks to it through C functions, so nothing else notices.
- The build caches on GitHub get new names, because Cargo doesn't see this setting change and would keep the old whisper.cpp. On your own Linux computer, run `cargo clean -p whisper-rs-sys` once (and with `--release`).
- `scripts/check-speech-build.mjs` stops a Linux release whose whisper.cpp has the wrong layout.
- The Docker build (`tools/build-desktop.sh --linux`) didn't copy `.cargo/config.toml` at all. Now it does, so it gets this setting and the one for older processors (DUB-34).

Tests: `client/desktop/src-tauri/src/main.rs` (inline: starts both libraries in one program; aborts without the fix), `tests/deploy/desktop-release.test.ts`.

Gameplay test: on Linux, make a project from a video with two people talking. The app stays open, and the project gets its characters and lines.
