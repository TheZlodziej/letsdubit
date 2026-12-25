# DUB-151: local and singleplayer games survive a crash

DUB-148 brings an Online party and its game back after a crash. Jakub, 25 Dec: "yes local and singleplayers should survive too."

## What changes

- **Local.** The party's server ends with the app. Open again starts it on the same port with the lobby it had: the same code, host token, host's name, and the players' places. Their apps and pages are still trying to connect (every 15 seconds at most), so they come back by themselves, with their characters and the takes they kept meanwhile. Someone who closed the page or the app joins again with the same address and the same name. The server needs no 5 minutes here: the offer is there however long ago the crash was. If another program has the port by now, the app says so and asks again. If the computer got another address on the network, the players need the new one.
- **Singleplayer.** At the next start the app asks "Open your game again?" when a game was left with takes that aren't exported. Open again leads to Record or Result, wherever it was; Delete the takes deletes them; Escape or Close leaves the question for the next start. An exported game, or one without a take, is deleted without asking.
- **An Online party the server has given up.** Its game is offered the same way, to go on alone, instead of being deleted.

This replaces finding 121's rule that a crashed game's folder is deleted at the next start. It goes when the host says no, or when the game is over as always.

## How

- `Hub::holding` (relay): a one-lobby server that has a lobby from the start, everyone away.
- `open-party.json` has the local server's port (`local`), and `over` once the party is gone but its game goes on: who played whom isn't on disk otherwise.
- `stage.json` in the game's folder: Result is open, and it's exported as it is now. The app writes it for a game played alone.
- `left_games` (project-folder) instead of `remove_leftovers`: deletes the games that are over and lists the rest, the last one first. One is offered at a time.

## Tests

Inline in `hub.rs`, `games.rs` and `open_party.rs`; `tests/contract/core_games_gone_wrong.rs`; `tests/ui/games-gone-wrong.test.tsx`.
