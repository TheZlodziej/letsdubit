# DUB-80: Watch videos in Library

Jakub, 22 Dec: "Allow video watching in library".

Library lists the dubbed videos, but watching one meant Reveal in File Explorer and another player.

- Each row that has a video gets **Play** (the canvas's button on Dubbed videos, H1), as an icon like the others in the row.
  Play is in the row's menu too, after Rename, and a click anywhere on the row but
  its buttons plays it (Jakub, 22 Dec 06:26: "clicking on the row (except for the buttons) should also open the preview").
- It opens over Library in a dialog titled with the video's name, and starts at once. The player has the system's own
  controls (pause, seek, volume, full screen), as on Export and Result. Close video (the ✕) or Escape closes it; Escape in
  full screen only leaves full screen.
- Previous video and Next video, beside the name, go through the list as it's shown: in its order, only what Search
  found, past exports without a video. They're off at the list's ends (Jakub, 22 Dec 06:27: "You should be able to go to
  the next video from the list too").
- An export without the dubbed video (only subtitles or voices) has no Play.
- If the file was moved or deleted: "Can't find the video. It may have been moved or deleted." If the system can't play
  it: "Can't play this video."

## How

`VideosPort.url(folder)`: the dubbed video as a URL to play, or null when it's gone. The desktop answers with the
command Export's preview already uses (`export_preview`), which lets the window read that one file.

## Tests

`tests/ui/watch-in-library.test.tsx`; the menu's order in `tests/ui/dubbing-feedback.test.tsx`.

## Gameplay test (desktop)

1. Library, Play on a video: it opens and plays with sound. Pause, seek, change the volume, go full screen and back.
2. Escape closes it and the sound stops. Click the row, and Play from ⋯: the same. Double-click the row: it still plays.
3. Next video and Previous video go through the list; with a search, only through what it found.
4. As a player, Download the result, then Play it in Library.
5. Delete a video's .mp4 in File Explorer, keep its folder, press Play: it says it can't find it.
6. Close the player, then Delete the video in Library: it goes.

## Not here

Subtitles over the video: exports have `.srt`, which the window's player can't show.
