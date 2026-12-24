# DUB-109: Follow playhead goes to the playhead at once

Jakub, 24 Dec: "follow playhead on change (when checked) should focus the playhead immediately without needing the video to play".

## What happens

- Ticking Follow playhead scrolls the timeline to the playhead right away, with the video paused or playing.
- A playhead already in view stays where it is: the timeline doesn't move.
- Unticking it never scrolls.

## Where

`Timeline.tsx`: ticking runs the same scroll that keeps the playhead in view while the video plays (DUB-63).
