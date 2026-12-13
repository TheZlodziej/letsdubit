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
Deviations: (filled in during phase 6)
