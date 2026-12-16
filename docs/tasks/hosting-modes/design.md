# Design: Where to host: alone, local server or online relay (DUB-22)

Who: host (desktop app); players see the connection status in their party tab.
Problem: "I don't want to rent a server to play at home, and I don't want any server to dub alone. When I do use one, I want to see who's connected and what's going on."

## Flows

1. Host a party, three choices in a segmented switch at the top of the lobby panel, remembered for next time:
   - **Alone** (default): no server, no code. People shows only you; the start button is Dub alone (DUB-11).
   - **Local network**: uses the local server on this computer. If it isn't running: "The local server is off" and Open Local server. When it runs: Generate a code makes a lobby on it; the panel shows the code and the addresses players type to reach this computer (IPv4 and IPv6, DUB-20).
   - **Online**: a relay server on the internet. The address field starts with the default relay; "Use default" puts it back. Generate a code makes the lobby there.
2. Default relay for a deployment: a config file shipped with the app (`defaults.json` beside it: `{ "relayUrl": "wss://…" }`) sets the Online default. Without it, the field starts empty and Generate a code is off until an address is typed.
3. Local server tab (new, in the sidebar under Join a party):
   - Port (default 7777), Start and Stop; status Running on port 7777, Stopped, or "Port 7777 is in use, pick another".
   - Addresses to share: one line per network address of this computer, with Copy.
   - Connected: everyone connected to the server (name once they join, device, address, connected for), each with Disconnect. The host's own app is listed as host.
   - Show logs: opens a panel with the server's log (time, connection opened or closed, lobby made, joined, left, disconnected, errors), newest last, Copy logs and Clear.
   - It keeps running while you use other tabs and stops when the app closes or the mode changes away from Local with no party running.
4. Connection status leaves the sidebar. It shows in the party tab only: the host's lobby panel (Connected, Reconnecting, Offline, with the dot) when hosting Local or Online, and the player's lobby when they joined someone.
5. Joining a party is the next task; until then Join keeps using the address it has.

Edge flows:
- Switching mode while a party is open: asks "End the party?" first.
- Local server stopped while a party runs: the party ends for everyone, like the host leaving.
- Windows Firewall asks the first time the server starts: the tab says players on other computers need it allowed.
- Online relay unreachable: the existing "Can't reach the relay" with Try again, now pointing at the address field, not Settings.

## Screens and states

- H4 Lobby: mode switch; Alone, Local (off, running), Online (default, custom) states; connection status in the panel.
- New "H7 Local server": stopped, running with nobody, running with people, port in use, logs open.
- Sidebar: no connection row; new Local server item.
- Proposed sheet changes: H7 artboards, the three-way switch in H4, the log panel.

## What it touches

- Network messages: none new between host and players; the relay gets an owner-only view (who is connected, disconnect someone, log lines) used inside the app, not over the network.
- Adapters: relay server embedded in the desktop app (same rooms code as the VPS relay), network addresses of this computer, defaults file reader.
- Profile: hosting mode and Online address (moved from Settings Connection).
- Platform specifics: firewall prompts (Windows, macOS), ports below 1024 refused.
