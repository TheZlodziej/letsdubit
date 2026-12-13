# Tests: Players join by code

| AC | Tests | Level |
| --- | --- | --- |
| AC1 | tests/contract/core_player.rs (join), tests/ui/player-flow.test.tsx (P1, P2, desktop join), tests/integration/relay_lobby.rs (join, routing) | Contract, component, integration |
| AC2, AC3 | core_player "refusals", player-flow "says why when refused" | Contract, component |
| AC4 | core_player "a drop rejoins", "name taken while rejoining", player-flow banners, core_host roster broadcasts | Contract, component |
| AC5 | core_player "host coming and going", "party can end", player-flow "ends with a way back" | Contract, component |
| AC6 | player-flow "fills the code from the join link" | Component |
| AC7 | player-flow microphone tests, core_host "mic ready" | Component, contract |
| AC8 | GP2: P1, P2, H4 vs canvas from 3 points of view | Manual with screenshots |
| AC9 | tests/e2e/wasm-player.e2e.test.ts (the WebAssembly build joins a real relay), tests/architecture | E2E, architecture |
