# DUB-148: keep takes when games go wrong

Ten findings from the test rounds, agreed with Jakub on 25 Dec ("all look good, start implementing"). When the server, the app, the disk, the microphone or a friend goes away during a game, the takes so far must stay, and the app must say what is lost.

## What was there already

186 (old takes shown as kept after being offline between two games) was fixed by DUB-121 and DUB-123: games are numbered, and a player's takes are kept by that number.

## What changes

- **11. The server is gone.** The party ends, but its game goes on for the host alone: on Record with every line and every take so far, or on Result. Who played whom stays, for Result and the export.
- **12. The app crashed.** While a party is open, `open-party.json` in the data folder has what is needed to go on with it. At the next start the app asks the server whether it still has the party (it joins under the host's own name, which is taken for as long as it does), and if so asks "Open your party again?". The crashed game's takes are gone (finding 121, on purpose), so its players go back to the lobby, and characters are given out again. A local party ended with the app, so nothing is asked.
- **124. The host's disk is full.** Start recording checks for the room two takes of every line need, plus 200 MB, and says how much is missing before the last game goes. If the disk fills up during a game, everyone is told, and the player whose take couldn't be saved sees it as not kept.
- **10. Start recording** asks first when the last result isn't exported.
- **14. The microphone fails.** The message on Record is short enough to read, and has Try again instead of Settings, which ended the game. The list of microphones next to it was already there.
- **187. A take says which game it is of.** One sent before the player heard of the next game is dropped.
- **32. Clips stop at 50% or 75%.** Cause: clips are made once for each name and round. A name that came back (Ola, Olga, Ola) had its old round, so the clips made and dropped during the change counted as made. A new round is now one more than any before.
- **45. Missing lines** are counted by the host session: lines of the characters in the game with no kept take and none coming in, also those of a friend who left.
- **183. Result** reads its numbers again whenever a take arrives.

## Between versions

The game number in `take` is optional, and `take_lost` and `host_disk` are messages of their own, which older apps skip. An older player's take is accepted as before; an older player still sees Kept for a take a full disk lost.

## Tests

`tests/contract/core_games_gone_wrong.rs`, `tests/integration/clips_arrive.rs` (a host, a server, players and the clip maker in 800 random orders: it found the cause of 32), `tests/integration/runtime_lobby.rs`, `tests/ui/games-gone-wrong.test.tsx`, and inline tests in the crates.
