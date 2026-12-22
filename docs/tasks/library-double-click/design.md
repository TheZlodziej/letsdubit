# DUB-82: Double-click opens a video in Library

Jakub, 22 Dec 19:43: "in library, double click should open a preview not just click".

- A double-click anywhere on a row but its buttons opens the video. One click does nothing. Projects already opens its
  rows this way. This replaces the single click of DUB-80.
- Play in the row and in its menu still opens it with one click.
- An export without the video still doesn't open.

## Tests

`tests/ui/watch-in-library.test.tsx`: a click on a row leaves Library as it is, a double-click opens the video.

## Gameplay test (desktop)

1. Library, click a row once: nothing opens. Double-click it: the video opens and plays.
2. Click Play in the row, then Play in ⋯: each opens it with one click. Double-click Play: it opens and keeps playing.
3. Double-click Delete and ⋯: the video doesn't open.
