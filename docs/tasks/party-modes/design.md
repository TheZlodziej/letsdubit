# DUB-36: One Party screen, pick a mode (Jakub, 19 Dec)

Branched from `dev` (d195006). Mock-up: Jakub's "one Party screen - Mode selection" boards, saved here as PNGs (before the 19 Dec 15:21 feedback; the design canvas has the current boards).

> I was thinking of that kind of redesign when it comes to the Host the party/Join lobby game. We can work on this more but I think its a good start

Who: host, player and someone dubbing alone (desktop app). The browser player is unchanged (DUB-35 owns it).
Problem: Host a party, Join a party and Dub alone are three places with three layouts. You have to know where to go before you know what you want to do.

## Flows

1. **Sidebar:** Host a party and Join a party become one item, **Play**, the first item in the sidebar. The Library heading goes: Play, Projects, Dubbed videos, then Local server and Settings at the bottom (Jakub, 19 Dec 16:54). Local server keeps its own tab (answer 5).
2. **Pick a mode** ([pick-mode.png](pick-mode.png)): three cards side by side, all the same size in every row, centred horizontally and starting at the top (Jakub, 19 Dec 19:48; the picture still shows them in the middle), each with an icon, a title, one line under it, its fields and one full-width primary button at the bottom. The buttons line up. No project on the cards: you pick it in the lobby, where you also give out the characters (Jakub, 19 Dec 15:21).
   - **Host a party** (two people icon): "Get a code for your friends." Online / Local switch, Server field (Online), **Host party**.
   - **Join a party**: "Enter the code from the host." Online / Local switch, then Server (Online), Lobby code with Paste, and Name, filled with your name from Settings (Jakub, 19 Dec 15:38); **Join party**.
   - **Singleplayer** (one person icon): "Voice every character yourself." **Start singleplayer**.
3. **Local** ([pick-mode-local.png](pick-mode-local.png)): Host reads "Share your server address with your friends." While the local server is off, **Open Local server** takes Host party's place (it opens the Local server tab). Once the server runs, the card says "Local server is on at <address>" and Host party is back. Join reads "Enter the host's server address." and asks for the Server address with Paste, then Name.
4. **After Host party** ([after-host.png](after-host.png)): the lobby. Cast on the left (Project picker, characters, Played by, Clips sent). On the right, Party: Lobby code `KXR-428` large, **Close lobby**, **Copy code**, **Copy browser link**; then Name, Microphone (picker, meter, Test mic, Hear myself); then People with the host marked Host. **Start recording** at the bottom right.
   Local ([after-host-local.png](after-host-local.png)): Server address in place of the code, **Copy address** in place of the copy buttons. The picture's **Local server** button went (Jakub, 19 Dec 19:58).
5. **After Join party** ([after-join.png](after-join.png)): the same lobby, read only. "Ola's party" over the code, **Leave party**, the host's project by name (no picker), Played by as text, and "Waiting for Ola to start" in place of Start recording.
6. **After Start singleplayer** ([after-singleplayer.png](after-singleplayer.png)): the same lobby with Singleplayer and **Change mode** at the top, every character played by You, People with only you, Start recording.
7. **Errors** (in Play's status bar since 19 Dec 19:58; the picture shows the first version, under the field): a taken name: "Error: Kuba is taken. Pick another name." ([name-taken.png](name-taken.png)). Can't reach the server, no such lobby and a closed lobby show the same way.
8. **Leaving:** Close lobby (asks first when people are in it, as now), Leave party and Change mode go back to Pick a mode.

## What it touches

- Project data: none.
- Network messages: players don't get the project's name today (they get characters, colours, lines and who plays them). Showing "Project Night bus - pilot scene" to a player needs the name added to the cast message the host sends (answer 6). Renaming yourself in the lobby (answer 3) needs a rename message from player to host, and the host's name sent again when the host renames. "Ola's party" uses the host's name, which players already get.
- Adapters: none new. Hosting mode, join server and profile stores as they are.
- Design canvas: the eight boards are on the canvas as H8 Party (row "One Party screen", dark page), with the answers and the 15:21 feedback applied: Server is a plain field (Server and Browser link base on Host, each with a revert-arrow button, "Use default" as its label for screen readers and hover), no Allowed, Local server back in the sidebar, Play first, cards centred, every start button primary, no project on the cards, Open Local server in place of Host party while the server is off.

## Non-goals

- The browser player's Join (DUB-35).
- Recording, Result and Local server's own tab: unchanged.

## Answers (Jakub, 19 Dec 12:03)

1. **Server is a text field, not a drop-down** (the mock-up's drop-down was a mistake). It works as today: filled with the server you're on, the build's online server for Online.
2. **New code:** dropped from the lobby.
3. **Name in the lobby:** editable, and the new name is what the party sees.
4. **Allowed:** removed, as in DUB-35 (Try again when the mic is blocked or missing).
5. **Local server:** keeps its own sidebar tab. Open Local server on the Host card still goes to it.
6. **Project name for players:** sent with the cast, so the player's lobby shows it.
7. **DUB-35 merges first;** this builds on it.

## Feedback (Jakub, 19 Dec 15:21)

> In host a party, before you can host a party, you need to open local server so the Host party button should be replaced with Open local server if the server is not ON.
> I also do not like singleplayer icon. It should be a single person.
> All start buttons (join start singleplayer and host party) should be primary color.
> Project selection should be in next window because even if you select it, you do not immediately start the game, you need to fill up who is playing who (even on singleplayer.
> I want the options to be centered in the window and Play tab on the left nav bar should be first option.

Applied in Flows 1 to 3.
