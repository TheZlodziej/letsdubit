# DUB-119: Exports don't lose takes, videos or the game

Jakub, 24 Dec: "Lets do them in batches. That apply to the same part of the app." This is the first batch, exporting: findings 2, 4, 57, 115, 122 and 125 of the tests of 24 December.

## What happens

| Finding | Before | Now |
| --- | --- | --- |
| 2 | Export on Result during a party's recording threw the players out and lost the take in progress | It asks "End recording?" first, with the same buttons as Progress. Yes ends the recording, then exports |
| 4 | Export again deleted the last export before making the new one | The last one stays until the new one is finished. If the new one fails, the last one is still there, on Result and for the players |
| 57 | Result forgot the export when you opened another screen, and warned that the game isn't exported | It remembers it until the game ends or the next one starts |
| 115 | The players' zip was made in memory, twice the export's size, even alone | It's written to a file, only in a party, and sent from there. The export is in Library before that |
| 122 | Opening Result again during an export let you start a second one | One export at a time. Result shows the one that is running |
| 125 | Exporting right after End recording missed takes still on their way | The export waits for them |

No new buttons and no new texts, but for the question in 2 ("Exporting ends the recording for everyone.") and an error when the zip can't be sent ("Couldn't send it to the players").

## How

- **An export in the making** is in `.letsdubit-export` in the folder it goes to, and is renamed when it's done. The last export is put aside, the new one takes its name, then the old one is deleted. Its Library entry is replaced in one write. If the last one can't be moved (Windows, a file in it is open), both stay. A crash leaves `.letsdubit-export`, which the next export there deletes.
- **What was exported** is kept by the app and not by the Result screen (`useExport`). A game that ended meanwhile is told apart by a counter, so an old game's export never shows as the new game's. The app also doesn't send it to the players of the new game.
- **The players' zip** is a file in the game's temp folder. `chunk::File` reads pieces from a `Source`: bytes in memory, or that file. The file goes when the result does, and it holds the game's folder until then. If it can't be read any more, the result is taken back.
- **Takes on their way:** when a player hears that recording ended, they answer `TakesSent`. Messages arrive in order, so every take they kept before is in by then. The export waits for each connected player's answer. It goes on without it after 10 seconds in which no take is arriving (an older version of the app doesn't answer), or after a minute.

Limits: exporting again needs room for both exports on the disk. A zip can't be over 4 GB. "Players can save the project" still packs the project in memory, and a player's app still puts the received zip together in memory.

Tests: `tests/ui/export-fixes.test.tsx`, `tests/contract/core_host.rs`, `tests/contract/core_player.rs`, `tests/contract/protocol_chunks.rs`, `client/adapters/project-folder/src/games.rs`, `client/desktop/src-tauri/src/export.rs`.
