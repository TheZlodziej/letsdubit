# DUB-80: Watch videos in Library

Jakub, 22 Dec: "Allow video watching in library".

Library lists the dubbed videos, but watching one meant Reveal in File Explorer and another player.

- Each row that has a video gets **Play** (the canvas's button on Dubbed videos, H1), as an icon like the others in the row.
  Play is in the row's menu too, after Rename, and a click anywhere on the row but
  its buttons plays it (Jakub, 22 Dec 06:26: "clicking on the row (except for the buttons) should also open the preview"). Since
  DUB-82 it takes a double-click.
- It opens over Library in a dialog titled with the video's name, and starts at once. Close video (the ✕) or Escape closes it; Escape in
  full screen only leaves full screen.
- The player has the app's own bar (Jakub, 22 Dec 06:36: "Let's try with custom navigation so its all cohesive"), as the
  canvas draws it on Result: Previous video, Play, Next video, time, Seek, length, volume, Full screen. Export and Result
  use the same player, so the browser's controls are gone everywhere; Result's has Subtitles on or off too. Volume is the
  editor's, remembered. Space plays and pauses, ← and → go 5 seconds, F is full screen. In full screen the bar goes when
  the mouse rests.
- Previous video and Next video go through the list as it's shown: in its order, only what Search
  found, past exports without a video. They're off at the list's ends (Jakub, 22 Dec 06:27: "You should be able to go to
  the next video from the list too").
- An export without the dubbed video (only subtitles or voices) has no Play.
- If the file was moved or deleted: "Can't find the video. It may have been moved or deleted." If the system can't play
  it: "Can't play this video."

## How

`VideosPort.url(folder)`: the dubbed video as a URL to play, or null when it's gone. The desktop answers with the
command Export's preview already uses (`export_preview`), which lets the window read that one file.

## Tests

`tests/ui/watch-in-library.test.tsx`, `tests/ui/video-player.test.tsx`; the menu's order in `tests/ui/dubbing-feedback.test.tsx`.

## Gameplay test (desktop)

1. Library, Play on a video: it opens and plays with sound. Pause, seek, change the volume, go full screen and back,
   with the bar and with Space, ← →, F. In full screen the bar goes when the mouse rests and Next video stays in full screen.
2. Escape closes it and the sound stops. Double-click the row, and Play from ⋯: the same.
3. Next video and Previous video go through the list; with a search, only through what it found.
4. As a player, Download the result, then Play it in Library.
5. Delete a video's .mp4 in File Explorer, keep its folder, press Play: it says it can't find it.
6. Close the player, then Delete the video in Library: it goes.

7. Export a video, and as a player open Result: the same bar. On Result, Subtitles turns them off and on.

## Not here

Subtitles over the video: exports have `.srt`, which the window's player can't show.
