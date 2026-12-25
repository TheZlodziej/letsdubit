# DUB-138: the lobby and Progress say what is going on

Ten places where the app left someone guessing, from the test findings of 25 Dec (numbers in brackets). Jakub's choices the same day: no "New project" button anywhere, the list itself says there are no projects; the reason a button is grey goes in the status bar.

| Finding | Now |
|---|---|
| No projects yet (22) | The lobby's project list opens and says "No projects yet" |
| A grey button without a reason (23) | The bar says why: "Sending clips to X", "Some clips didn't reach X. Try again in Clips sent.", "Waiting for X to come back". "Everyone has a part" shows only when Start recording works. Export says "Include something first" |
| A server that is down (31) | The bar says "Connecting…" until the server answers or can't be reached |
| No character (24) | "You have no character in this game. You can play in the next one." |
| The host left the game first (25) | Players get "X is back in the lobby" with Back to lobby |
| The video came while in the lobby (26) | Players get "The dubbed video is ready" with Watch |
| Lines done (43) | Progress names who is still recording; the host gets "Everyone is done" on another screen |
| Coming back (173) | Any message from the host ends "X lost connection" |
| Close lobby after an export (36) | No warning about takes: they are in the result |
| Disconnect on Local server (37) | Asks first, like Remove in the lobby; someone still connecting goes at once |

The notification rule stays: nothing pops up for what the open screen already shows. Pop-up titles may take two lines, so a name doesn't cut them.

Good news counts its 5 seconds only while the app or page is in use (Jakub, 25 Dec, on the web: "the player gets no notification"). The dubbed video came while he exported in the app, and its message was gone before he was back on the page.

For (25) the host's state has a new field, `hostInLobby`. It is sent only when false and read as true when missing, so older apps keep working; with an older host the message doesn't come.

Tests: `tests/ui/clearer-lobby.test.tsx`, `tests/ui/notifications.test.tsx`, `tests/contract/core_host.rs`, `tests/contract/core_player.rs`, codec-json's unit tests.
