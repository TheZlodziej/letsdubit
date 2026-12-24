# DUB-113: The sound stays in step with the lines after cuts

Jakub, 24 Dec: "Fix sound drift if there is clear bug"

## The bug

Cutting a video makes its playback copy from the parts that stay: each part is converted on its own, then they are joined. A converted part is a little longer than asked, because it ends on a whole picture and a whole packet of sound. The join put each part after the real end of the one before, so every cut made the rest of the video start later than the lines say: about 46 ms a cut in the test, 0.4 s after nine.

## What changes

All in `Media::make_proxy` of `client/adapters/ffmpeg`:

- The join is told how long each part is meant to be, so each one starts exactly on time.
- No picture of a part starts after the part's end, where it would flash by in the next one.
- The parts keep their sound uncompressed and exactly as long as asked; it is compressed once, at the join. The picture is still joined without converting it again.

A video with nothing cut out is made as before. Projects that are already cut keep their copy until the next cut, which makes it again from the whole video.

Tests: `client/adapters/ffmpeg/src/lib.rs` (inline; needs FFmpeg).

Gameplay test: cut four or more parts out of a video, then play a line near the end: it starts and ends with the words.
