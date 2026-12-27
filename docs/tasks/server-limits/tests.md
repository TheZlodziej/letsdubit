# DUB-196: Tests

- `server/relay/src/limits.rs`, `server/relay/src/rooms/hub.rs` (inline): counting per network, whose address it is, lobbies, the 15 minutes.
- `tests/integration/relay_limits.rs`: one network's limits over real WebSockets behind a proxy's header.
- `tests/integration/runtime_lobby.rs`: an idle lobby closes, and the host's and the player's app know why.
- `tests/contract/`: the new messages, names, and what the host's app says about waiting.
- `tests/ui/server-limits.test.tsx`: warnings, reasons, "3 / 8", and names.
- `tests/deploy/pi-deploy.test.ts`: the header and the memory limit.
