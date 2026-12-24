# DUB-101: Lines less than 1 second apart join

Jakub, 23 Dec: "In our algorithm we join lines that are less than 5s (or 3s) apart. Make it 1 second apart now."

## What changes

- When lines are found, one character's words stay in one line until a pause of 1 s (`PAUSE_MS` in `client/core/src/detect.rs`). It was 3 s.
- The same pause decides whether a laugh or a sigh joins the words next to it.
- The pause is measured on the speech itself, before each line gets up to 1 s of room on both sides (`pad`). Two lines with a pause of 1 to 2 s between them share it, so they touch and never overlap.
- Unchanged: whoever speaks in between, the lines still join, and a line runs 20 s at most, ending at a full sentence.

Projects that already have lines keep them; new projects get the shorter pause.

Tests: `client/core/src/detect.rs` (inline).

Gameplay test: make a new project from a video where someone pauses for 1 to 3 s: they get two lines, not one.
