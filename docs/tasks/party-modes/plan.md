# Plan: One Party screen (DUB-36)

| Module | Change |
| --- | --- |
| shared/protocol frames | `ClientFrame::Rename { name }` (kind 7), `RelayFrame::Renamed { peer, name }` (kind 13). VERSION unchanged: new kinds only |
| server/relay rooms hub | Rename: checks the name like Join (invalid, taken by the host or another player), tells the renamed peer and the host |
| client/core game | `NameError { Taken, Invalid }`; `LobbyState` carries the project name |
| client/core host | `set_project`, `rename`; Renamed updates the host or the player (their parts and clips stay); refusals land in `rename_error` |
| client/core player | `rename` while joined; Renamed for me; `project` and `rename_error` in the view |
| client/adapters codec-json | `project` in LobbyState JSON; `name`, `renameError`, `project` in the views |
| client/desktop, client/wasm | `host_rename`, `player_rename`; the host sends the picked project's name |
| client/ui ports, adapters | `rename` on HostPort and PlayerPort; `NameError` |
| client/ui components | Sidebar: Play first, no Library heading. `UseDefault` revert icon button; `revert` and `person` icons; play and party styles from tokens |
| client/ui features/play | PlayScreen (Host, Join, Singleplayer cards), NameField |
| client/ui features/lobby | LobbyScreen: one layout for host Online, host Local and Singleplayer; top block per mode; no mode switch, no New code |
| client/ui features/player | PlayerLobby in the same layout; MicField moves to MicPanel |
| client/ui features/join | JoinScreen is the browser's only; the desktop joins from Play |
| client/ui App | Play place; Singleplayer state; Close lobby asks when people are in it; renames; leaving a party during Record doesn't open Result |
