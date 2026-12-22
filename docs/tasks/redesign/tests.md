# Tests: Redesign (DUB-81)

| AC | Test |
| --- | --- |
| AC1 | tokens.test.ts; theme.test.ts "theme.ts and tokens.css have the same two defaults"; redesign-rules.test.tsx "no screen draws its own icon"; each screen compared with its artboard in Light and Dark (pictures, 22 Dec) |
| AC2 | redesign-rules.test.tsx "Corners": the inner corner worked out from the box's radius, border and padding |
| AC3 | notifications.test.tsx "In the app", "The bell and the pop-ups", "What the party says", "What a project says" |
| AC4 | notifications.test.tsx "newest first; one with the same key takes the last one's place", "a connection that drops and comes back shares a key" |
| AC5 | settings-colours.test.tsx "Own colours"; theme.test.ts "nothing picked leaves tokens.css alone…"; core profile and profile-file tests (Rust) |
| AC6 | theme.test.ts "any colours at all can still be read, one changed or all four" |
| AC7 | settings-colours.test.tsx "Search" |
| AC8 | redesign-rules.test.tsx "Status bar" |
| AC9 | finish-early.test.tsx "Esc asks too, and Esc again keeps recording" |
| AC10 | The tests every earlier task left, updated where only the look changed |

Tests that looked for old class names, sizes or places were changed to the new ones; none was removed for failing. The
comments from Jakub that they stand for are still in them. Three things Jakub's approved canvas changed on purpose:
the preview of a new project keeps the video's shape instead of a fixed height, the join screen has no picture, and
the setup steps have names instead of dashes.
