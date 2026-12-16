# Plan: Where to host (DUB-22)

| Module | Change |
| --- | --- |
| server/relay rooms | `Hub::member` (who a connection is) and `Hub::drop_member` (owner disconnect: a player is removed as if kicked, a host closes the lobby) |
| server/relay lib | `serve_owned(listener, hub, log)` returns the server and a `Control` (people, disconnect); logs connections, lobbies, joins, leaves and disconnects. `Connection::peer_addr` |
| server/relay adapters | `addresses`: this computer's IPv4 and IPv6 addresses to share (no packets sent), as `ws://` URLs |
| client/desktop | Embeds the relay: `server_start/stop/status/disconnect/logs/clear_logs`; `host_start(relay)`; `defaults_relay` reads `defaults.json` beside the app |
| client/ui ports | `HostPort.start(relayUrl)`, `HostingChoice`, `LocalServerPort`, `defaultRelay` |
| client/ui lobby | "Where to host" switch (Alone, Local network, Online), relay field with Use default, local addresses, connection status in the panel |
| client/ui local-server | New Local server tab: port, Start/Stop, addresses with Copy, Connected table with Disconnect, Show logs |
| client/ui sidebar, settings, player lobby | No status in the sidebar; Local server item; Connection group gone from Settings (Browser link base moves under Online); status in the player's lobby |

Deviations:
