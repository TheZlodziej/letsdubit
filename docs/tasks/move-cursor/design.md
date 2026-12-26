# DUB-179: The move cursor for drag and drop

Jakub, 26 Dec: "drag and drop shouold probably have cursor move".

- A line on the timeline has the move cursor (four arrows), over it and while it's dragged, instead of DUB-171's open and closed hand. It's the only thing in the app that is dragged to another place.
- A click also picks a line. It has the move cursor all the same, because the hand would hide that it can be dragged.
- Unchanged: a line's ends keep ↔, since they resize it. Status bar messages that don't fit keep the open and closed hand: a drag scrolls them and moves nothing.
- A file dragged into the desktop app has the system's cursor, which the app can't set.

Tests: `tests/ui/mouse-cursors.test.tsx`.
