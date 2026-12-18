# Plan: Assign characters to players (DUB-9)

| Module | Change |
| --- | --- |
| client/core game | `Character`, `Part` (Nobody, Host, Player(name), Original), `Role`; `LobbyState` carries `roles` |
| client/core host | `set_cast` (keeps parts of characters already there), `assign`; the cast is in `LobbyView`; a player who leaves frees their parts; the lobby goes out only while open |
| client/core player | `PlayerView.roles` from the lobby message |
| client/adapters codec-json | `roles` in `lobby_state` (absent in older messages); `PartJson`, `CharacterJson`, `cast` in the lobby view, `roles` in the player view |
| client/desktop | `host_set_cast`, `host_assign`; a new party keeps the cast picked before it |
| client/ui | `HostPort.setCast/assign`; Played by list per character; footer "N characters without a player" / "Everyone has a part"; the player's lobby lists the cast and "You play" |

Deviations:
- Start recording stays off with players: sending clips and recording together are DUB-10 and DUB-12.
