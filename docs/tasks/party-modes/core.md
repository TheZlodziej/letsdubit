# Core: One Party screen

Core sentence: A host, a player or someone alone can start from one Party screen so that they pick what to do there, not where to go.

Written with Jakub's answers in design.md (19 Dec 12:03).

## Acceptance criteria

1. The sidebar has one **Play** item, first in the sidebar and with no Library heading, in place of Host a party and Join a party. Local server keeps its own item.
2. Play with no party running shows three cards, Host a party, Join a party and Singleplayer, all the same size, centred horizontally and starting at the top (Jakub, 19 Dec 19:48), with the titles, lines and buttons from the canvas (H8 Party). Each card's button sits at the same height and is primary. Singleplayer's icon is one person. No card has a Project field.
3. Host and Join each have their own Online / Local switch. Host's is remembered as now (Where to host); Join's is remembered with the join server.
4. Host, Online: Server field (as today: the server in use, else the build's online server) and Browser link base, each with a revert-arrow icon button named Use default, off while the field has the default; Host party. The defaults come from the build: dev.letsdubit.pl on dev and task branches, play.letsdubit.pl on main (Jakub, 19 Dec 19:58). Host, Local: while the local server is off, Open Local server (opens the Local server tab) in place of Host party; while it runs, Host party; its address isn't shown on Play.
5. Join, Online: Server field (as Host, with Paste), Lobby code with Paste, Name (your saved name), Join party, in that order. Join, Local: Server address with Paste, Name, Join party.
6. The project is picked in the lobby's Cast (host and Singleplayer), next to who plays whom; Start recording stays off until one is picked.
7. Errors from the Host and Join cards show in Play's status bar (Jakub, 19 Dec 19:58), and the field they are about gets a red edge; a taken name: "<name> is taken. Pick another name." Errors are red, never start with "Error:", and are all shown, split by | (Jakub, 19 Dec 22:08); a name refused in the lobby shows in its status bar too.
8. After Host party, Join party or Start singleplayer, Play shows one lobby: Cast on the left, the Party panel on the right (top block for the mode, then Name, Microphone, People), and the footer. Microphone has no Allowed label; a blocked or missing mic shows Try again and the red line from DUB-35.
9. Top block: host Online shows Lobby code, Close lobby, Copy code, Copy browser link (no New code); Close lobby is a cross with no label; host Local shows Server address (the web app's, https://…, which Join takes too; ws://… without the web app), Close lobby, Copy address, Copy browser link (Local server is in the sidebar); player shows "<host>'s party", the code, Leave party; Singleplayer shows Singleplayer and Change mode.
10. A player's Cast is read only and shows the host's project name; the footer reads "Waiting for <host> to start". Host and Singleplayer have Start recording.
11. Singleplayer's Cast lists every character as played by You, and Start recording opens Record for all of them (today's Dub alone).
12. Close lobby, Leave party and Change mode return to the three cards. Close lobby still asks first when people are in it.
13. Changing Name in the lobby renames you for everyone in the party (host or player); a name someone else has is refused with the Join card's error wording.
14. Every Use default in the app (Party cards, Settings, anywhere else) is the revert-arrow icon button with no visible text; a UI test fails on a text Use default button.
15. Picking a project gives every character Keep original voice. Start recording asks first when a player has no character ("Ola has no character. Are you sure you want to start?"); the footer names them too (Jakub, 19 Dec 20:12).
16. Starting the local server makes no lobby; Host party does (Jakub, 19 Dec 20:12).
17. The web version has no sidebar. Its Join a party has the Online / Local switch: Online asks for the lobby code, Local for the server address and port. On a local server's own page both are filled in from the page and Local is picked; elsewhere the last address, else `192.168.` and port 6767. A join link still shows no address (Jakub, 19 Dec 20:12).
15. New labels reuse the app's words (`tests/ui/consistent-names.test.ts` passes); colours and spacing come from tokens.
