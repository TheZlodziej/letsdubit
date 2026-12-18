# Tests: Host creates a lobby

| AC | Tests | Level |
| --- | --- | --- |
| AC1 | tests/ui/host-flow.test.tsx "first launch" | Component |
| AC2 | tests/contract/core_profile.rs, tests/ui/profile-rules.test.ts (one shared fixture: tests/fixtures/profile-cases.json), host-flow "keeps Continue off" | Contract, component |
| AC3 | tests/integration/relay_lobby.rs (code shape, unique codes), tests/contract/core_host.rs (display code, link), host-flow "hosting a party" | Integration, contract, component |
| AC4 | relay_lobby "host takes the lobby back", core_host backoff and resume, host-flow "Reconnecting" | Integration, contract, component |
| AC5 | relay_lobby "leaving closes the lobby", hub unit tests for the 5-minute limit (server/relay/src/rooms) | Integration, unit |
| AC6 | core_host "unreachable relay", host-flow "cannot be reached" | Contract, component |
| AC7 | host-flow "copies the code and the link" | Component |
| AC8 | Design check against H0, H1, H4 in the desktop app (gameplay test GP2) | Manual with screenshots |

Also: tests/integration/relay_ws.rs moved to the new `serve` signature; tests/architecture allows dev-dependencies (test-only crates).
