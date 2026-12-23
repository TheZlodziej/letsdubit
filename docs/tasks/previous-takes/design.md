# DUB-93: Go back to a previous take

Jakub, 23 Dec: "I'd like to be able to go back to one of my previous attempts. This way, if anyone presses record again by accident, or is unable to make a better recording, they can go back to the previous one."

The design is on the canvas, Record row: "Record: takes, previewing a previous one", "Record: how takes are kept" and "Record: takes, light". Jakub approved it on 23 Dec at 17:13, after these changes: a Preview button on every take, the current take first and marked Current, a "Previous takes" splitter, no times, no "Take 4" labels, waveforms with the tracks' thick bars, and 5 previous takes instead of 3.

## What you see

- **Takes** is a button at the end of the Take start row. It's always there, off until the line has a previous take and while recording (Jakub, 23 Dec: "i dont want the button to appear out of nowhere").
- It opens a menu: the current take, marked Current, then Previous takes, newest first. Each row has Preview and the take's waveform. Every waveform bar is 3 px wide with 1 px between, at any width: a narrower window shows fewer (Jakub, 23 Dec).
- Preview plays the line with that take, over the video, as the Preview button does. The current take stays the same. Your take shows the waveform of the take in Preview until it stops (Jakub, 23 Dec). While it plays the button is Stop.
- A click on a previous take makes it the current one and closes the menu. The one it replaces goes under Previous takes.
- Escape or a press elsewhere closes the menu.

## Rules

- A line keeps its current take and 5 previous ones. One more recording drops the oldest previous take, but never the take that was current until then: whoever went back to their first take and pressed Retake by accident still has it.
- Each take keeps its own Take start and Normalize loudness.
- A take you go back to is Recorded, not kept yet, like a new one: Next line, Finish and leaving a party's Record keep it. In a party it is then sent to the host, in place of the one sent before.
- A line whose times changed since the take was recorded still says "Times changed, record again".
- Going back doesn't change how many takes the stats at the end count.
- Previous takes go with the game, like the current one (DUB-79). Only the current take is ever exported.

## How it's kept

- A take has a number, counting up for its line. Its files are named with it (`takes/<line>-<number>.wav`, and the same in `takes/raw/`) and never move, so going back only changes `game.json`: `takes` has each line's current take, `previous` the others.
- `client/core/src/take.rs` has the rules for the host and Singleplayer. A player's takes are in the page's memory (`partyTakes.ts`), with the same rules.
- The host keeps only the last take a player sent for a line: the previous ones are the player's, on their side. No party message changes.

Tests: `tests/contract/core_take.rs`, `client/adapters/project-folder/src/games.rs`, `tests/ui/previous-takes.test.tsx`.
