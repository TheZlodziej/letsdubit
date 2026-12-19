# DUB-36: One Party screen, pick a mode (Jakub, 19 Dec)

Branched from `dev` (d195006). Mock-up: Jakub's "one Party screen - Mode selection" boards, saved here as PNGs.

> I was thinking of that kind of redesign when it comes to the Host the party/Join lobby game. We can work on this more but I think its a good start

Who: host, player and someone dubbing alone (desktop app). The browser player is unchanged (DUB-35 owns it).
Problem: Host a party, Join a party and Dub alone are three places with three layouts. You have to know where to go before you know what you want to do.

## Flows

1. **Sidebar:** Host a party and Join a party become one item, **Party** (users icon). Local server leaves the sidebar: it opens from the Party screen.
2. **Pick a mode** ([pick-mode.png](pick-mode.png)): three cards side by side, each with an icon, a title, one line under it, its fields and one full-width button at the bottom. The buttons line up.
   - **Host a party**: "Pick a project and get a code for your friends." Online / Local switch, Project, Server (Online), **Host party**.
   - **Join a party**: "Enter the code from the host." Online / Local switch, Lobby code with Paste, Server (Online), **Join party**.
   - **Singleplayer**: "Voice every character yourself." Project, **Start singleplayer**.
   - The card you can act on has the blue button: Host party when nothing is typed, Join party once a code is in ([code-entered.png](code-entered.png)).
3. **Local** ([pick-mode-local.png](pick-mode-local.png)): Host reads "Pick a project and share your server address." and shows **Open Local server** in place of Server. Join reads "Enter the host's server address." and asks for the Server address with Paste.
4. **After Host party** ([after-host.png](after-host.png)): the lobby. Cast on the left (Project picker, characters, Played by, Clips sent). On the right, Party: Lobby code `KXR-428` large, **Close lobby**, **Copy code**, **Copy browser link**; then Name, Microphone (picker, meter, Test mic, Hear myself); then People with the host marked Host. **Start recording** at the bottom right.
   Local ([after-host-local.png](after-host-local.png)): Server address in place of the code, **Copy address** and **Local server** in place of the copy buttons.
5. **After Join party** ([after-join.png](after-join.png)): the same lobby, read only. "Ola's party" over the code, **Leave party**, the host's project by name (no picker), Played by as text, and "Waiting for Ola to start" in place of Start recording.
6. **After Start singleplayer** ([after-singleplayer.png](after-singleplayer.png)): the same lobby with Singleplayer and **Change mode** at the top, every character played by You, People with only you, Start recording.
7. **Errors on the cards:** a taken name opens a Name field on the Join card with "Error: Kuba is taken. Pick another name." ([name-taken.png](name-taken.png)). Can't reach the server, no such lobby and a closed lobby show the same way under the field they are about.
8. **Leaving:** Close lobby (asks first when people are in it, as now), Leave party and Change mode go back to Pick a mode.

## What it touches

- Project data: none.
- Network messages: players don't get the project's name today (they get characters, colours, lines and who plays them). Showing "Project Night bus - pilot scene" to a player needs the name added to the cast message the host sends. "Ola's party" uses the host's name, which players already get.
- Adapters: none new. Hosting mode, join server and profile stores as they are.
- Design canvas: the three-card Party screen and the Party panel's Name and Microphone block are new. Proposed: add the mock-up's boards to the canvas as "P2 Party, pick a mode".

## Non-goals

- The browser player's Join (DUB-35).
- Recording, Result and Local server's own tab: unchanged.

## Open questions

1. **Server drop-down:** what is in it? Proposed: the build's online server, servers you used before, and "Other…" to type one. Where does Browser link base go: Settings?
2. **New code:** the mock-up has no New code in the lobby. Drop it (Close lobby then Host party does the same)?
3. **Name and Microphone in the lobby:** the cards have no Name or Microphone, so you set them in the lobby. Does a name change there rename you in the party?
4. **Allowed** beside Microphone: DUB-35 removes it and uses Try again instead. Keep DUB-35's way here?
5. **Local server in the sidebar:** gone, as in the mock-up, or kept above Settings?
6. **Singleplayer's project and the lobby's project:** one choice shared by both cards and the lobby, or each card its own?
7. **Project name for players:** add it to the cast message (a protocol change), or leave the player's Project row out for now?
8. **Order with DUB-35:** it changes the same Join screen and the mic line. Merge DUB-35 first and build this on it?
