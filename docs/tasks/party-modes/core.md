# Core: One Party screen

Core sentence: A host, a player or someone alone can start from one Party screen so that they pick what to do there, not where to go.

Written with Jakub's answers in design.md (19 Dec 12:03).

## Acceptance criteria

1. The sidebar has one **Party** item in place of Host a party and Join a party. Local server keeps its own item.
2. Party with no party running shows three cards, Host a party, Join a party and Singleplayer, with the titles, lines and buttons from the mock-up. Each card's button sits at the same height.
3. Host and Join each have their own Online / Local switch. Host's is remembered as now (Where to host); Join's is remembered with the join server.
4. Host, Online: Project, Server field (as today: the server in use, else the build's online server), Host party. Host, Local: Project, Open Local server (opens the Local server tab), Host party (off until the server runs).
5. Join, Online: Lobby code with Paste, Server field (as Host), Join party. Join, Local: Server address with Paste, Join party.
6. Only one card's button is blue: Join party once a code or address is typed, else Host party.
7. Join errors show on the Join card under the field they are about; a taken name opens a Name field there with "Error: <name> is taken. Pick another name."
8. After Host party, Join party or Start singleplayer, Party shows one lobby: Cast on the left, the Party panel on the right (top block for the mode, then Name, Microphone, People), and the footer. Microphone has no Allowed label; a blocked or missing mic shows Try again and the red line from DUB-35.
9. Top block: host Online shows Lobby code, Close lobby, Copy code, Copy browser link (no New code); host Local shows Server address, Close lobby, Copy address, Local server; player shows "<host>'s party", the code, Leave party; Singleplayer shows Singleplayer and Change mode.
10. A player's Cast is read only and shows the host's project name; the footer reads "Waiting for <host> to start". Host and Singleplayer have Start recording.
11. Singleplayer's Cast lists every character as played by You, and Start recording opens Record for all of them (today's Dub alone).
12. Close lobby, Leave party and Change mode return to the three cards. Close lobby still asks first when people are in it.
13. Changing Name in the lobby renames you for everyone in the party (host or player); a name someone else has is refused with the Join card's error wording.
14. New labels reuse the app's words (`tests/ui/consistent-names.test.ts` passes); colours and spacing come from tokens.
