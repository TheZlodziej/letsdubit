# Tests: IPv6 (DUB-20)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | `any_address_listens_on_ipv6_and_ipv4`: binds `[::]:0`, pings over `[::1]` and `127.0.0.1` | tests/integration/relay_ws.rs |
| AC2 | IPv6 cases in the shared fixture (bracketed accepted, unbracketed and unclosed give `ipv6_brackets`), run by core and UI | tests/fixtures/profile-cases.json, tests/contract/core_profile.rs, tests/ui/profile-rules.test.ts |
| AC2 | "says how to write an IPv6 address" (message text) | tests/ui/profile-rules.test.ts |
| AC3 | Join link from `wss://[2001:db8::7]/relay` keeps the brackets | profile-cases.json `links` |
| AC4 | Manual (needs a computer with IPv6 turned off) | gameplay-tests.md GP3 |
