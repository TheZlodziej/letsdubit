# Plan: Relay skeleton

Summary: a std-only room loop behind Listener and Connection traits, a tokio-tungstenite adapter, a fake for tests, a distroless Docker image, the server compose, an HTTPS profile in the web compose and the setup guide.

| Module / file | Change |
| --- | --- |
| server/relay/src/ports | `Listener`, `Connection`, `Incoming`, `Outgoing` |
| server/relay/src/rooms | `serve_connection`: "ping" -> "pong", ignore the rest |
| server/relay/src/adapters/ws | `WsListener`, `WsConnection` over tokio-tungstenite |
| server/relay/src/adapters/fake | `FakeConnection` with scripted input |
| server/relay/src/lib.rs | `serve(listener)`: accept loop, one task per connection |
| server/relay/src/main.rs | composition root; `LETSDUBIT_RELAY_LISTEN` (default 0.0.0.0:7777); `health` and `whoami` subcommands for Docker |
| server/relay/Dockerfile | build on rust:bookworm, run on distroless cc, non-root |
| deploy/server | compose.yaml (`LETSDUBIT_RELAY_PORT`), .env.example |
| deploy/web | `https` profile: Caddy for `LETSDUBIT_DOMAIN`, `/relay` to `LETSDUBIT_RELAY_UPSTREAM` |
| docs/server-setup.md | requirements, ports, start, change port, HTTPS, update |

Interfaces: Listener, Connection (relay). New dependencies: tokio, tokio-tungstenite, futures-util (relay adapters and main only), Caddy (deploy only).
Commit order: 1. ports, rooms, fake 2. ws adapter, serve, main 3. image and compose 4. HTTPS profile 5. guide.
Risks: none with fallbacks needed.
Deviations: (filled in during phase 6)
