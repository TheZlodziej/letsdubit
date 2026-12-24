# DUB-121: Parties survive a lost connection

Jakub, 24 Dec: "Yes. and start implementing", to the "Parties and lost connections" batch: findings 116, 117, 118, 152, 153 and 158 of the tests of 24 December.

## What happens

| Finding | Before | Now |
| --- | --- | --- |
| 116 | A take kept while the player's or the host's connection was down never reached the host, though it read "Kept" | It goes once both are back |
| 117 | After the host's connection dropped, players got no more clips, and no dubbed video | Everyone there is sent their clips, the dubbed video and the project offer again. A player who has the whole video keeps it |
| 118 | When the host's network hung while sending, Close lobby and giving characters did nothing | They work at once. A piece that can't be sent for 30 seconds counts as a lost connection |
| 152 | Stop on the Local server page threw away a game that isn't exported, without saying so | It asks, with Close lobby's words, also when nobody is connected. The game ends with the server |
| 153 | Picking another project in the lobby during a recording took the game away from everyone | Project is off while a game is recorded. Host party in Projects opens the lobby without changing the project |
| 158 | A player who left or renamed while the host was offline stayed in the cast, with an empty "Played by" | Who left gives their characters back to the original voice; who renamed keeps them under the new name |

No new buttons. The only new words are in Stop's question.

## How

- **Takes (116).** The player's session keeps each take until the host says it's in (`TakeIn`), and sends one at a time, so a long wait offline doesn't flood the relay, which drops whoever falls 64 frames behind. The host gives each game a number (`Game`), and says it when the game starts, when a player joins and when the host is back. That is when takes that wait are sent. With another number they belong to a game that is over, so they go. A cancelled game changes the number too. `TakesSent` (DUB-119) waits until the last take is in.
- **Files (117).** When the host is back, what was sent to each player is forgotten, as when a player comes back. An export goes out under one file id each time, so a player who has all of it answers `HaveResult`, and the host stops sending it. A project file on its way is asked for again by itself.
- **A hung network (118).** The runtime writes in a task of its own, one frame at a time, and connects without waiting for it. Leaving drops what still waits to go, so Leave is next, and closes the connection after 2 seconds at most.
- **The cast (158).** When the host is back, the old and the new list of people are compared by their number in the party.

## Older versions

The new messages (`Game`, `TakeIn`, `HaveResult`) are only added, like `TakesSent` in DUB-119, so the version isn't raised: an app without them ignores them. With an older host a player sends takes as before, once.

Limits: takes that wait are in memory, so closing the app or reloading the page loses them.

Tests: `tests/contract/core_host.rs`, `tests/contract/core_player.rs`, `tests/integration/runtime_lobby.rs`, `tests/ui/lost-connections.test.tsx`.
