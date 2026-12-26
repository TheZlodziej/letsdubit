# DUB-178: Long videos load on the Mac

Found while testing batch38 on Jakub's Mac: a video of about two hours never loads in the editor or in Record, and nothing says so. In Record the countdown and REC started, and the take never ended.

- **Cause (likely; the Mac has to confirm it)** An mp4 starts with an index of every picture and sound, about 60 KB for each minute at 30 pictures a second. Tauri answers `asset://` with at most 1,000 KB at a time, however much is asked for. A long video's index then takes several answers (88 minutes, which loads: about 5; 104, which doesn't: about 6), and AVFoundation, which plays the web view's videos on macOS, gives up. A 3-hour video with few pictures has a small index, and loads.
- **Fix** On macOS the app answers `asset://` itself (`own_files.rs`, in place of Tauri's own). An answer that would cut the index goes on to its end, up to 64 MB. All else comes in pieces of 1,000 KB as before, so no whole video is read into memory. The addresses stay, and so do the files the page may read: the same list Tauri keeps is asked. Windows and Linux keep Tauri's answers.
- **Message** The editor and Record say "Can't play this video." in the video's place, as Library, Export and Result do. In the editor Play is off and the lines can still be edited. In Record, Record and Preview are off; a countdown or Preview ends, and a take keeps what was said so far.
- For a line at the video's start, whose countdown runs on a still picture, the take waits until the video is there.

Tests: `own_files.rs`, `tests/ui/long-videos.test.tsx`.
