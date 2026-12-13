# Players join by code

Who: players, in the desktop app or a browser; the host sees them arrive.
Problem: friends need to get into the host's lobby with only a code and a name, from whatever they have, and get their place back if their connection drops.

## Flows

1. Browser player opens the join link (https://<server>/j/KXR-428) or the web client's start page. P1 Join shows Lobby code (filled from the link, Paste button), Name, Microphone (device list and a level meter; the browser asks for mic access), and Join party.
2. Desktop player: Home, Join a party, types the code, Join. The same P1 screen opens with the code filled in and their profile name.
3. Join party: the relay checks the code and the name. On success the player lands on P2 Lobby: "You play" (empty until the host assigns a character, DUB-9), Microphone, People (from the host: names, device, status), Cast (empty until DUB-9), and "Waiting for <host> to start".
4. The host's People list shows the new player at once, with Desktop or Browser, and "Mic ready" once the player's mic works.
5. Name already used by a connected player: "<name> is already in this lobby" under the field, Join stays on so they can change the name and try again.
6. Name of a disconnected player: the relay gives them that place back. The button said "Join party"; afterwards the host's People shows them connected again. ("You'll continue as Grandma Ox" needs characters, DUB-9.)
7. Connection lost: a banner "Connection lost. Reconnecting…" on every player screen; the app rejoins with the same code and name on its own (1, 2, 4 ... 15 s apart).
8. Host away: banner "Jakub lost connection. Waiting for them to come back." Host back: the banner goes.
9. Lobby closed (host left or stayed away 5 minutes): "The party ended." with a button back to Join.
10. Kicked: "The host removed you from the party." with a button back to Join.

Edge flows:
- Wrong code: "No party with this code" under the code field.
- Lobby full: "This party is full (8 people)".
- Mic blocked in the browser: Microphone says how to allow it (site settings), and Join stays off.
- Old app version: "Update DubParty to join this party."

## Screens and states

- P1 Join (desktop and browser): new, name taken, wrong code, full, mic blocked.
- P2 Lobby for players (desktop and browser), with connection banners.
- H4 Lobby for the host: People now fills from real players, status "Mic ready".

## What it touches

- Game messages (inside the relay's Send/Deliver): LobbyState (host to all), PlayerStatus (player to host, mic ready). JSON, behind a Codec port.
- client/core: PlayerSession state machine, game messages, host broadcasts LobbyState.
- Adapters: JSON codec (serde_json), browser WebSocket and mic (Web APIs, TS adapters), WebAssembly bridge (wasm-bindgen) so the browser runs the same PlayerSession, Tauri for the desktop player.
- Web Docker image: builds the WebAssembly package.

## Non-goals

- Showing the cast on P1 before joining (the canvas shows it): the player has no data from the host before joining. P2 shows it once there are characters (DUB-9).
- Test mic, play back, hear myself (DUB-11, with recording).
- Kick button for the host (no place for it on the canvas yet).

## Open questions

- None. Chosen: the player's browser keeps the last name in local storage.
