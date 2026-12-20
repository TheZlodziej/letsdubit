# DUB-49: The next game waits until everyone is back in the lobby

Jakub, 20 Dec 04:31: "host could start another game before everyone pressed back to lobby". A player still watching the result was pulled into the next game.

- A player's app tells the host when it leaves the lobby for a game (Progress, Record, Result) and when it is back. It goes with the mic status, again after every reconnect.
- The host's Start recording is off until every connected player is back; the status bar says "Waiting for Ola to go back to the lobby".
- A disconnected player doesn't hold the game up. Removing a player doesn't either.
- Looking at Settings or Projects from Result isn't going back to the lobby.
- An app without this (an older version) counts as in the lobby, as before.

`inLobby` is left out of the messages while true, so older apps read them as they did.

Tests: `tests/contract/core_host.rs`, `tests/contract/core_player.rs`, codec-json, `tests/ui/back-in-lobby.test.tsx`.

Gameplay test: host and one player end a game. The host goes back to the lobby first: Start recording is off and names the player. The player presses Back to lobby: it's on.
