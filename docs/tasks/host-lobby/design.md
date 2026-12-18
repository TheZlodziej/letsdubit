# Host creates a lobby

Who: host (desktop app).
Problem: before anyone can dub, the host needs a lobby on the relay and a code to give friends. The host's own connection can drop (Wi-Fi, VPN, sleep), and that must not end the party.

## Flows

1. First launch (H0): the host types a name and the relay server address and presses Continue. The app remembers both, plus a random computer ID, and opens Home.
2. Home (H1): the sidebar has Projects, Dubbed videos, Join a party and Settings. With no projects yet, Projects says so and still offers Host a party.
3. Host a party: the app connects to the relay and asks for a lobby. The Lobby screen (H4) opens with the code in large type (KXR-428), Copy code, Copy link, and the People list with the host as "Jakub (you, host)", Desktop, Ready. The sidebar shows "Party KXR-428" with Lobby, Record and Result.
4. Host loses the connection: the sidebar status turns to "Reconnecting". The app retries (1, 2, 4 ... up to 15 seconds apart) and takes the lobby back with its host token. Players see "Host is away" and then "Host is back" (DUB-5 shows it on their screens).
5. Host is away for more than 5 minutes: the relay closes the lobby. The host's app says the lobby closed and offers to host a new one.
6. Host closes the app: the app says Leave to the relay, which closes the lobby at once and tells every player. (The canvas has no Leave button, so closing the app is how a host ends a party.)
7. Settings (H1 Settings): change name, relay server, theme (System, Light, Dark); see the computer ID.

Edge flows:
- Relay unreachable at Host a party: "Can't reach the relay at <address>. Check the address in Settings." with Try again.
- Relay address not ws:// or wss://: Continue and Save stay off, message under the field.
- The relay restarts while the host is away: the token is no longer known, so the host gets "This lobby closed" and can host a new one.

## Screens and states

- H0 First launch: name, relay server, Continue. Invalid fields block Continue.
- H1 Home shell: title bar with window controls (desktop), collapsible sidebar, Projects (empty state), Settings.
- H4 Lobby: code panel, People, Cast (empty until projects exist, DUB-6 and DUB-9), footer with checks and Start recording (off until DUB-9 and DUB-11).
- Status in the sidebar: Connected (green), Reconnecting (amber), Offline (grey).

## What it touches

- Relay: lobby registry with codes, host tokens, host away and back, closing.
- Network messages: CreateLobby, LobbyCreated, ResumeHost, HostResumed, HostAway, HostBack, LobbyClosed, Leave, Error (from DUB-3).
- Interfaces (client/core ports): ProfileStore (name, relay address, theme, computer ID), Random, RelayLink (send and receive frames).
- Adapters: profile file (JSON in the app data folder), OS random, WebSocket client (tokio-tungstenite), Tauri for the UI bridge and window controls.
- Relay ports: Random (OS random adapter).

## Non-goals

- Players joining (DUB-5), projects (DUB-6), cast (DUB-9).
- The Dubbed videos list (DUB-14). It shows its empty state.
- Speech model download in Home's footer and Settings (DUB-7).

## Open questions

- None. Chosen without asking: the host's away time is 5 minutes, the reconnect backoff tops out at 15 seconds. Both are constants and easy to change.
