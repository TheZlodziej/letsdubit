# Tests: Where to host (DUB-22)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | Alone is picked the first time: no code, Dub alone; remembered; opens on the remembered choice | tests/ui/hosting-modes.test.tsx |
| AC2 | Online shows the relay; Use default; Generate a code uses it; no relay and no default: off; wrong address says why | same |
| AC3 | Local network with the server off says so and opens the Local server tab | same |
| AC4 | Local server tab starts on a port, lists addresses with Copy, Stop; a taken port says so; ports below 1024 refused | same |
| AC5 | With the local server running, Generate a code makes the lobby on it and shows the addresses | same |
| AC6 | Lists who is connected; Disconnect | same; tests/integration/relay_owner.rs (`lists_who_is_connected…`, `disconnecting_a_player…`) |
| AC7 | Show logs, Copy logs, Clear, Hide logs | same; relay_owner.rs `logs_connections_lobbies_joins_and_disconnects` |
| AC8 | No status in the sidebar; host lobby panel and player lobby show it | tests/ui/hosting-modes.test.tsx |
| AC9 | Mode switch off and Stop off while a party is open | same |
| AC10 | Manual against the canvas | gameplay-tests.md GP6 |
| Settings | No Connection group | same |
