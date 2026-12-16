# Plan: Players join by code

Summary: a PlayerSession in client/core next to the HostSession, both speaking JSON game messages through a Codec port; one runner drives either session on desktop and in a bot; the browser runs the same session compiled to WebAssembly.

| Module / file | Change |
| --- | --- |
| client/core/src/game.rs | `GameMessage::{LobbyState, PlayerStatus}`, `Person` |
| client/core/src/session.rs | `Effect` (moved from host), `Session` trait, backoff |
| client/core/src/host.rs | generic over `Codec`; host name; broadcasts LobbyState on every roster change; reads PlayerStatus |
| client/core/src/player.rs | `PlayerSession`: join, refusals, rejoin with backoff, host away/back, ended, mic status |
| client/core/src/ports | `Codec` |
| client/adapters/codec-json | `Codec` with serde_json |
| client/runtime | tokio runner for any `Session` (moved from the desktop's host driver) |
| client/wasm | wasm-bindgen bridge: `PlayerClient` (session + JSON codec), effects and views as JS values |
| client/desktop/src-tauri | player commands and `player` event next to the host ones |
| tools/bot-player | CLI player for gameplay tests (`bot-player <relay> <code> <name>`) |
| client/ui/src/ports | `PlayerPort`, `MicPort`, `NameStore`, `Person`, `joinCode` |
| client/ui/src/adapters/wasm | `PlayerPort` in the browser: WebSocket, keepalive, timers around the wasm `PlayerClient` |
| client/ui/src/adapters/browser | `MicPort` (getUserMedia, Web Audio level), `NameStore` (localStorage) |
| client/ui/src/adapters/tauri | `PlayerPort` through Tauri |
| client/ui/src/features | join (P1), player-lobby (P2), lobby (H4 People statuses), shared split-form layout |
| client/web | `/j/<code>` route, Caddy serves index.html for it already; Dockerfile builds the wasm package |

Interfaces: Codec (core), PlayerPort, MicPort, NameStore (UI).
New dependencies: serde, serde_json (codec-json, wasm), wasm-bindgen (wasm), tokio (runtime). Tool: wasm-bindgen-cli 0.2.130.
Commit order: 1. core 2. codec + runtime + desktop 3. wasm + browser adapter 4. UI 5. web Docker 6. bot.
Deviations:
- View JSON shapes (LobbyJson, PlayerJson) live next to the codec in client/adapters/codec-json, so the desktop bridge and the WebAssembly bridge send the UI the same shapes.
- The bot lives in tests/bot (it is a test tool), not tools/.
- The wasm package is generated into client/web/src/wasm (git-ignored); the web composition root passes the wasm class to adapters/wasm, so client/ui never imports generated code.
- Browsers reach the relay at /relay on the web client's own address: Caddy (client/web and deploy/web) and Vite in development pass it on. `?relay=` overrides it for testing.
- Relay fix: after a failed write it keeps reading what the client already sent. Clients now close gracefully (read until the relay hangs up). Without both, a player's Leave was lost on Windows when the socket reset.
- Primary buttons (`.pri`) were grey since DUB-4: a later `.btn` rule in app.css overrode them. The canvas repeats `.pri` after `.btn`; app.css now does too.
- The desktop app keeps the mic status when a new join replaces the player session.
