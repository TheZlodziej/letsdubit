# Results: Host creates a lobby

Run 2026-12-13 on Windows 11, relay in Docker Desktop (deploy/server), desktop app from a debug build with the WebView2 debug port.

| Check | Covers | Result | Notes |
| --- | --- | --- | --- |
| tests/ui/host-flow.test.tsx (13) | AC1-AC4, AC6, AC7 | pass | |
| tests/ui/profile-rules.test.ts + tests/contract/core_profile.rs | AC2 | pass | one shared fixture |
| tests/contract/core_host.rs (9) | AC3, AC4, AC6 | pass | backoff 1, 2, 4, 8, 15, 15 s |
| tests/integration/relay_lobby.rs (7) | AC3-AC5 | pass | real WebSockets |
| hub unit tests (15) | AC5 | pass | 5-minute host limit, 8 people, names ignore case |
| tests/integration/relay_ws_client.rs (3) | AC3, AC6 | pass | incl. wss:// handshake |
| e2e (server, web, HTTPS, desktop build Linux and Windows) | regression | pass | 10 of 10; first run caught a stale pnpm lockfile (fixed) |
| GP1 host a party for real | AC1, AC3, AC7 | pass | Continue, Host a party, code EZR-328 from the Docker relay |
| GP2 screens vs canvas | AC8 | pass | screens/h0, h1, h1-settings, h4 in dark and light: layout, text and tokens match H0, H1, H4. Differences: empty states (no projects yet), no title in the title bar (no project) |
| GP3 relay restart | AC5 | pass | "This lobby closed." within 1 s (screens/gp3-closed.png) |
| GP4 network drop (relay paused 45 s) | AC4 | pass | Reconnecting after 28 s, back with the same code YTL-586 right after (screens/gp4-reconnecting.png) |

Not run: the lobby on a real Linux server (DUB-2 GP1), CI (no remote yet).
