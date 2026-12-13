# Plan: Host creates a lobby

Summary: a std-only lobby hub in the relay, a std-only host session and profile in client/core, three small adapter crates, and the H0, H1 and H4 screens wired through Tauri.

| Module / file | Change |
| --- | --- |
| server/relay/src/rooms/hub.rs | `Hub<R: Random>`: lobbies by code, host token, host away and back, join, rejoin, routing, kick, leave, 5-minute host limit. Sans-IO: frames in, `Out` list out. |
| server/relay/src/ports | `Random` port |
| server/relay/src/adapters/random | `OsRandom` (getrandom) |
| server/relay/src/adapters/ws | frame size limit from the protocol |
| server/relay/src/lib.rs | runtime: one hub task, one task per connection, bounded outbox per connection |
| client/core/src/profile.rs | `Profile`, `Theme`, `check_name`, `check_relay`, `join_link` |
| client/core/src/host.rs | `HostSession` state machine: `host`, `connected`, `frame`, `connection_lost`, `retry_due`, `leave`, `view` returning `Effect`s |
| client/core/src/ports | `ProfileStore`, `Random` |
| client/adapters/profile-file | `ProfileStore` as JSON in the app data folder (serde_json) |
| client/adapters/os-random | `Random` (getrandom) |
| client/adapters/relay-ws | WebSocket client (tokio-tungstenite): `connect(url)` gives a frame sender and receiver |
| client/desktop/src-tauri | composition root: commands `profile_load`, `profile_save`, `host_start`; event `lobby`; host driver task; Leave on window close; frameless window |
| client/ui/src/ports | `Platform`, `ProfilePort`, `HostPort`, `WindowPort`, `ClipboardPort` |
| client/ui/src/adapters/tauri | Tauri implementations of the ports |
| client/ui/src/adapters/browser | clipboard |
| client/ui/src/components | TitleBar, Sidebar, Icon, Footer, shared CSS from the canvas |
| client/ui/src/features | welcome (H0), home (H1 Projects, Dubbed videos, Join, Settings), lobby (H4), profile rules |

Interfaces: as above; all use core or protocol types only.
New dependencies: getrandom 0.3 (relay, os-random adapter), serde/serde_json (profile adapter, desktop DTOs), tokio-tungstenite (relay-ws adapter), @tauri-apps/api (UI Tauri adapter).
Commit order: 1. relay hub 2. core profile and host 3. adapters 4. UI screens 5. desktop wiring.
Deviations:
- The relay hub also does join, rejoin, routing and kick now, because it is one module; DUB-5 builds the player side on it.
- Keepalive added: clients send "ping" every 10 s; the relay and the desktop client treat 30 s of silence as a lost connection. Without it a dead network looked like a live connection forever.
- `client/adapters/relay-ws` brings its own TLS provider (rustls with ring) so wss:// works.
- Settings save on leaving a field (the canvas has no Save button); Regenerate computer ID is left out (it would orphan host tokens).
- The Home footer (speech model) and the Join view's Join button wait for DUB-7 and DUB-5.
- Leaving a party = closing the app (the canvas has no Leave button).
