# Gameplay tests: Host creates a lobby

GP1 Host a party for real
Setup: relay in Docker (deploy/server), desktop app from `pnpm dev:desktop`, no profile yet.
Steps: 1. Type a name and ws://localhost:7777, Continue. 2. Host a party. 3. Copy code, paste it somewhere.
Expected: Home opens after Continue; Lobby shows a code like KXR-428; the pasted text is that code.

GP2 Screens match the canvas
Setup: as GP1.
Steps: compare H0, H1 Projects, H1 Settings and H4 with the canvas, in dark and light.
Expected: same layout, text and colours (tokens), same title bar and sidebar.

GP3 Relay restarts under the host
Setup: GP1 done, lobby open.
Steps: 1. `docker compose restart relay`. 2. Watch the sidebar.
Expected: Reconnecting, then "This lobby closed." (the relay forgot it) with Host a new party.

GP4 Host's network blips
Setup: GP1 done. Steps: stop the relay container for 10 s, start it... (same as GP3 on a restartless relay: kill the host's connection with a firewall rule or sleep the laptop for under 5 minutes).
Expected: Reconnecting, then Connected with the same code.
