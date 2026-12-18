# DUB-31: Local multiplayer (Jakub, 17 Dec 16:13)

Branched from `dev` (76922b6).

> Let's work on multiplayer now.
> - First local lobbies: the local lobby should not need a code because you cannot make 2 lobbies on the same self-hosted server
> - Web app: the online website should allow players to join to local server (preferrably through url - lobby params in query params) even though it's hosted online.
> - Local server: should allow for hosting also the web version of the app locally, not just the relay (add a switch for that?); should be located next to the settings (on the bottom on the left bar)

1. **One lobby per local server, no code.** The server the app runs (Local server) holds one lobby at most. Hosting a second one there is refused ("This server already has a party"). Joining it needs no code: a join with any code, or none, goes to its one lobby. The deployed relay is unchanged: codes as before.
2. **Host, Local mode:** "Open the lobby" instead of "Generate a code"; once open, the panel shows the address players use (`ws://192.168.1.20:6767`, click to copy) and a browser link when there is one (item 4). No New code.
3. **Join a party (desktop):** a Local / Online switch like the host's. Local asks for the party server's address only; Online asks for the lobby code (and the server, when the build has no online default).
4. **Website joins a local server by link:** `https://<site>/?server=ws://192.168.1.20:6767`. The website then joins that server's lobby: name and microphone only, no code. The host's Local panel copies this link when the app knows the website (the Browser link base, or the site of the online relay `wss://<site>/relay`). Chrome and Edge ask the player once to allow the local network; other browsers may refuse an insecure `ws://` from an https page (said in the README, not in the app).
   `?code=KXR-428` also fills the code, like `/j/KXR-428`.
5. **Local server serves the web app** (switch "Web app"; Jakub 16:55: "do self-signed https"): the same port serves the web app over https with a self-signed certificate kept in the data folder, and wss:// for it; plain http is sent to https; ws:// for desktop apps as before. The link is `https://<address>:<port>/?server=wss://<address>:<port>`.
6. **Sidebar:** Local server moves to the bottom, above Settings.
