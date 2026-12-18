# Results: Players join by code

Run 2026-12-13 on Windows 11. Relay and web client in Docker Desktop (deploy/server, deploy/web on port 8080). Host and desktop player: two debug builds of the desktop app (the player with its own WebView2 folder). Browser player: Microsoft Edge (headless) on http://localhost:8080/j/<code>. Mics were the browsers' fake devices.

| Check | Covers | Result | Notes |
| --- | --- | --- | --- |
| tests/contract/core_player.rs (11) | AC1-AC5 | pass | refusals, rejoin backoff 1, 2, 4 s, name taken while rejoining retries, host away and back, ended, mic status |
| tests/contract/core_host.rs (11) | AC1, AC4, AC7 | pass | every change in people goes to all players; mic ready |
| codec-json unit tests (2), wasm bridge unit test (1) | AC9 | pass | documented JSON shapes |
| tests/integration/runtime_lobby.rs (4) | AC1, AC2, AC5 | pass | host and players as real sessions through the real relay; ran 3 times in a row |
| tests/ui/player-flow.test.tsx (14) | AC1-AC7 | pass | P1 browser and desktop, P2, banners, ended, H4 Mic ready |
| tests/e2e/wasm-player.e2e.test.ts (2) | AC9 | pass | the WebAssembly player joins a real relay next to a bot host; taken name, wrong code, party ended, unreachable |
| e2e (server, web with the wasm build, HTTPS, desktop build Linux and Windows, wasm player) | regression | pass | 12 of 12; first run caught the desktop build image missing tests/bot (fixed) |
| GP1 full lobby from three seats | AC1, AC6, AC7 | pass | host Jakub (desktop), Marek (desktop app, Join a party), Ola (browser via /j/ZPP-365). The host saw Marek Desktop Mic ready and Ola Browser Mic ready; each player saw the host, the others and "(you)" |
| GP2 screens vs canvas | AC8 | pass | screens/p1-*, p2-*, h4-players-* in dark and light match P1, P2 (MyLines) and H4. Differences: no cast yet (DUB-9), so "You play" says the host picks characters; Test mic and Hear myself come with DUB-11 |
| GP3 name taken, then rejoin | AC2, AC4 | pass | the browser got "marek is already in this lobby" (screens/p1-browser-taken-dark.png). A bot Sam killed hard showed as away on the host; Sam joining again got the place back |
| GP4 host leaves | AC5 | pass | closing the host app: both players showed "The party ended." within a second (screens/p2-ended-desktop.png) |
| GP5 eight people | AC3 | pass | host and 7 bots; the next bot was refused with lobby full |

Found and fixed while checking: the desktop app dropped the mic status on joining (host showed Connected, not Mic ready); primary buttons were grey since DUB-4.

Known limit: a desktop host using the default relay ws://localhost:7777 copies links to localhost:7777, where there is no web client. To try browser players on one computer, set the relay to ws://localhost:8080/relay (through the web client); on a server with HTTPS the links work as they are (docs/server-setup.md).
