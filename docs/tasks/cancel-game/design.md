# DUB-62: The host going back to the lobby during a game cancels it for everyone

Jakub, 21 Dec 03:40: "go back to lobby on host account should make everyone go back (but only if it's during the game [meaning cancel the game]). Prompt host that it will lose progress and everyone else will also be disconnected. I dont think it happened on web."

Before: leaving Progress or Record as the host (the Lobby tab, Back, any other tab) asked "End the recording?" and ended it, but the players took that for the end of the game and waited on Result for a video that never came, on the desktop and in the browser alike.

- During a game (Progress or Record, recording on), leaving for anywhere but Progress, Record or Result asks "Cancel the game?": "The takes so far are lost, and Ola and Sam go back to the lobby." Buttons: Cancel the game, Keep recording. With nobody connected it says only that the takes are lost.
- Cancel the game: recording stops for everyone, the game's takes are cleared, and the host goes where they asked to go.
- Every player, desktop and browser, goes from Progress, Record or Result straight back to the lobby; Result doesn't show and the sidebar has no Result.
- End recording (the button on Progress) is unchanged: the game is over and goes to Export and Result.
- After a game, Back to lobby on Export or Result is unchanged.

`cancelled` goes in the lobby state the host sends, left out while false, so older apps read it as before; a player who reconnects after a cancel goes to the lobby too. Starting or ending a recording clears it.

Tests: `tests/contract/core_host.rs`, `tests/contract/core_player.rs`, codec-json, `tests/ui/cancel-game.test.tsx`, `tests/ui/record-feedback.test.tsx`.

Gameplay test: host and two players (one desktop, one browser) start a game. The host clicks Lobby, reads the names in "Cancel the game?", presses Cancel the game. Both players are in the lobby, and the host's Start recording is on.
