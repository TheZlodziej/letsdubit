# Plan: UI feedback

| Where | Change |
| --- | --- |
| client/core host.rs | `remove(peer)` sends Kick |
| client/desktop | `host_remove` command |
| client/ui ports | HostPort.remove, MicChoice (kept mic) |
| client/ui adapters | browser MicChoice (localStorage), resume the AudioContext, Tauri host_remove |
| client/ui features | lobby side panel right, PlayerLobby same, JoinScreen in the app layout, Host a party page, Settings Microphone group |
| client/ui components | Sidebar Host a party tab, .empty centred and greyed |

Deviations: (filled in during phase 6)
