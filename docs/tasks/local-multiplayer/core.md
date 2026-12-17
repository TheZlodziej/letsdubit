# DUB-31 core changes

- `letsdubit-relay` `Hub::one_lobby(random, away)`: a hub that holds at most one lobby. `CreateLobby` while one exists → `Error(LobbyExists)`. `Join` ignores the code and joins the one lobby (`NoSuchLobby` when there is none). `Hub::new` is unchanged (codes).
- `letsdubit-protocol` `ErrorCode::LobbyExists = 13`.
- `letsdubit-core` `PlayerSession`: an empty code means "the server's only lobby" and is sent as `""`; a typed code that isn't one is still refused at once.
- `letsdubit-core` `profile::local_join_link(web_base, server)`: `<web_base>/?server=<server, URL-encoded>`; `web_base` from the Browser link base, else `https://<site>` of a `wss://<site>/relay` online relay; none → no link.
