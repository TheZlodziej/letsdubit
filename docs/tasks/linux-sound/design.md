# DUB-168: The microphone, videos and Paste on Linux

Jakub, 26 Dec: "give me next batch". Findings 5, 126, 127 and 148 of the tests of 24 December, all of the Linux app. WebKitGTK, the web view there, leaves to the app what the others do by themselves.

- **5** `linux.rs` turns the microphone on in the web view and answers its two questions (use a microphone, list them): yes for the app's own pages, no for any other page and any other question. WebDriver says yes by itself, so only the app started without it shows whether this works.
- **126** Three causes, all fixed:
  - `linux.rs` tells GStreamer where the .deb keeps the plugin that reads `asset://`, and lets WebKitGTK use it. Tauri 2.13 does the same, and both together do no harm.
  - That plugin takes `?t=…` as part of the file's name. On Linux a file that was written again gets another number of slashes in front of its path instead (`freshSrc`). The adapter makes every such address; the pages use it as it is (they added `?v=` themselves, so the finished video and the one in the editor didn't play).
  - H.264 and AAC need `gstreamer1.0-libav`. The .deb recommends it. It can't depend on it: the app updates itself with `dpkg -i`, which fails when a package is missing. The AppImage carries GStreamer and the plugins.
- **127** On Linux, MediaRecorder gives an empty file for a microphone, and there is none at all without `gstreamer1.0-plugins-bad`. There the take is recorded with Web Audio alone (`webaudio/tape.ts`), which needs no extra package. Windows, macOS and the browsers keep MediaRecorder. An empty recording is refused in `core` too, on every system. A quiet or silent one is still a take (Jakub, 24 Dec: "do not detect silent takes").
- **148** What was copied in the app is handed over by the app's own window, and Paste waited for it in the window's thread. On Linux it now waits in another.

Tests: `tests/ui/linux-sound.test.ts`, `tests/deploy/desktop-release.test.ts`, `tests/contract/core_take.rs`, `linux.rs`.
