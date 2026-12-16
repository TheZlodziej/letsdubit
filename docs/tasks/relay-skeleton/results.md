# Results: Relay skeleton

Run 2026-12-13 on Windows 11 (host), Docker Desktop 27.2.

| Check | Covers | Result | Notes |
| --- | --- | --- | --- |
| tests/contract/relay_connection.rs | AC1, AC2 | pass | fake connection |
| tests/integration/relay_ws.rs | AC1, AC2 | pass | real WebSocket, 3 tests incl. two clients at once |
| tests/e2e/server-compose | AC3, AC4 | pass | healthy, uid not 0, port 17777 |
| tests/e2e/web-https | AC5 | pass | Caddy local CA for localhost, wss /relay answers pong |
| tests/architecture relay_rule | AC6 | pass | |
| tests/docs/server-setup | AC7 | pass | |
| tests/e2e/build-desktop (regression) | DUB-1 AC5 | pass after fix | desktop build image now copies server/ (new workspace member) |
| GP1 relay on a real Linux server | AC3, AC4, AC7 | not run | no server yet; relay runs in Docker Desktop on Jakub's PC |

Deviations from plan.md: the WebSocket handshake runs on each connection's task instead of in `accept`, so a slow client cannot block others.
