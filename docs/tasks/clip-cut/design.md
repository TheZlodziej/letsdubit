# Design: Keep only parts of the video (DUB-17)

Asked by Jakub and a tester on 15 Dec: pick start and end when importing a file; change the clip's start and end in the line editor; shorten it, cut the end off, cut parts out of the middle.

## What the host sees

- New project from a file has From and To, like a YouTube link (the same digits-only fields).
- The line editor has a **Clip** button. It opens "Parts of the video to keep": one row per part (From, To, in the whole video's time), Add part, a remove button on each row, and the total length. Keep makes a new playback copy from those parts, one after another.
- While the copy is made, the project's row says "Making playback copy" with progress and the editor closes; the lines move with the video. A line in a part that was cut out is removed; one that crosses a cut ends at it.
- Cutting can be undone by opening Clip again: the whole video is still in the project's folder.

## How

- `Project.clip: Option<Clip>`; `Clip { source_ms, parts: Vec<Span> }`, spans in the whole video's time, sorted, not overlapping, each at least 1 s. `length_ms` stays the playback length (the sum of the parts).
- `Media::make_proxy` takes the parts (empty = all of it). FFmpeg: one part uses `-ss`/`-to`; several use `trim`/`atrim` and `concat`.
- Core `clip::playback_time` maps whole-video time to playback time and back; `recut` makes the new copy into a temporary file, then swaps it in, moves the script's lines and saves. A failed recut keeps the old copy and lines.
- The speech, waveform and picture already use the playback copy, so they follow the cut.
- The project folder stores `clip` (optional, so older projects read as uncut).
