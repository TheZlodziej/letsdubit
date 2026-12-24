# DUB-114: Closing the window asks before takes or a party are lost

Jakub, 24 Dec: "Start fixing serious ones". This is number 1 in the UX test of 0.1.140, found by all three testers: "The window's X asks nothing. Takes are lost, and a host's party ends for everyone."

## Why

The window's Close asked only about unsaved changes in Settings and the lines editor. Leaving Record and Close lobby ask, but Close went past both. On Windows and Linux, Alt+F4 and Close in the taskbar didn't ask even about unsaved changes, because only the drawn button did.

## What happens

Closing the window asks "Close the app?" (Close the app, Cancel) and says what is lost:

| When | Says |
| --- | --- |
| You host and players are connected | Ola and Sam will be disconnected. |
| A game has takes that aren't exported: yours alone, or your party's | The takes so far are lost. |
| You play in a party that is recording | The recording is still going on. You leave it and the party. |
| Settings or the editor has unsaved changes as well | Your unsaved changes will be lost. |

- It asks on every screen, also in Setup, because a party or an unexported game goes on behind them.
- Only unsaved changes: "Leave without saving?" as before.
- Nothing to lose: the window closes at once. That includes an empty lobby (Close lobby doesn't ask there either), a player in a lobby, and a game already exported. Recording again after an export asks again.
- The question goes away by itself if there is nothing left to lose, and takes the place of another question about leaving.

## Where

- `App.tsx` works out what is lost in one place, for the drawn Close and the system's.
- `WindowPort.holdClose` is there on every system now, not only the Mac, so Alt+F4 and the taskbar ask too. The window is held only while there is something to lose. `close` uses `destroy`, which isn't held, so its permission moved to `capabilities/default.json`.
- `ExportScreen` says when a game is exported (`onExported`).

- On a Mac, ⌘Q and Quit in the menu close the window, so they ask the same (`quit.rs`). The system's own Quit ends the app without telling it, so ours takes its place.

Limits: Quit in the Mac's Dock menu, and logging out or shutting down, still don't ask, because the app isn't told first. Closing a browser player's tab doesn't ask.

Tests: `tests/ui/ask-before-closing.test.tsx`, `tests/deploy/mac-window.test.ts`.
