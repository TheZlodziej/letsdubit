# DUB-178: Long videos load on the Mac

Found while testing batch38 on Jakub's Mac: a video of about two hours never loads in the editor or in Record, and nothing says so. In Record the countdown and REC started, and the take never ended.

- **Cause** (confirmed on the Mac, 26 Dec) An mp4 starts with an index, made of tables. AVFoundation, which plays the web view's videos on macOS, reads it in parts and asks for a long table in one go. Tauri answers `asset://` with at most 1,000 KB at a time, however much is asked for, and when a table comes cut, AVFoundation gives up. The 2-hour video's longest request was 1,355,872 bytes; it got 1,024,000 and failed, and loads when it gets them all. That is 11.3 KB for each minute, so the limit is at about 90 minutes: 88 loads, 104 doesn't. The whole index (5 MB there) can be longer than 1,000 KB without harm.
- **Fix** On macOS the app answers `asset://` itself (`own_files.rs`, in place of Tauri's own). What is asked for in the index is given whole, up to 64 MB. All else comes in pieces of 1,000 KB as before, so no whole video is read into memory. The addresses stay, and so do the files the page may read: the same list Tauri keeps is asked. Windows and Linux keep Tauri's answers.
- **Message** The editor and Record say "Can't play this video." in the video's place, as Library, Export and Result do. The subtitle over the picture goes. In the editor Play is off and the lines can still be edited. In Record, Record and Preview are off; a countdown or Preview ends, and a take keeps what was said so far.
- For a line at the video's start, whose countdown runs on a still picture, the take waits until the video is there.

Tests: `own_files.rs`, `tests/ui/long-videos.test.tsx`.
