# Tests: One Party screen (DUB-36)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | Play first in the sidebar, no Library heading, no Host a party or Join a party items | tests/ui/party-modes.test.tsx |
| AC2 | three cards with their lines and primary buttons; the cards' grid starts at the top, centred horizontally, with equal cards and the buttons lined up (stylesheet) | same |
| AC3 | Host's switch is remembered; a remembered local join server opens Join on Local | same |
| AC4 | Online: Server and Browser link base with Use default; Local off: Open Local server; Local on: "Local server is on at"; an unreachable server says so on the card | same |
| AC5 | Join Online: Server, Lobby code, Name in that order, joins; Join Local: Server address and Name | same |
| AC6 | the project is picked in the Cast; Start recording is off until then | same |
| AC7 | a taken name shows under Name; no party with this code under Lobby code | same |
| AC8 | the lobby: Cast, the Party panel with Name, Microphone, People, the footer. Mic Try again and the red line stay covered by join-redesign.test.tsx | same |
| AC9 | host Online and Local top blocks; no New code | same; lobby-server-feedback.test.tsx |
| AC10 | a player's lobby: host's party, code, Leave party, the project by name, Clips column, waiting footer | same |
| AC11 | Singleplayer: every character played by You, Start recording opens Record | same |
| AC12 | Close lobby asks only when people are in it; Change mode and Close lobby go back to the cards | same; navigation-and-modes.test.tsx |
| AC13 | the host and a player rename through the party; a taken name is refused; Singleplayer just saves it | same; tests/contract/core_host.rs, core_player.rs; relay hub inline tests |
| AC14 | no text Use default (or Use online) button anywhere in the UI source; Use default buttons are square icon buttons named Use default | same |
| AC15 | tests/ui/consistent-names.test.ts | tests/ui/consistent-names.test.ts |

Protocol: `Rename` (client kind 7) and `Renamed` (relay kind 13) round-trip in tests/contract/protocol_frames.rs. The project name travels in `LobbyState` (codec-json `lobby_state_carries_the_project_name`).

Changed tests (the old Host a party and Join a party pages are gone):

- Every test that clicked the Host a party or Join a party link now goes through Play (`tests/ui/fakes/play.ts`: `openPlay`, `card`, `hostParty`, `startSolo`). "Generate a code" is gone: Host party starts the party.
- hosting-modes.test.tsx: switching mode while hosting (old AC9) is removed; the lobby has no mode switch. navigation-and-modes.test.tsx now checks that Close lobby leaves an empty party without asking.
- lobby-server-feedback.test.tsx, server-panel-feedback.test.tsx: New code is gone; the code is `.party-code` and the buttons share the width in `.party-actions`.
- local-multiplayer.test.tsx: the local lobby shows Server address, Copy address and Local server (canvas) instead of the website link.
- player-flow.test.tsx: the host row carries the Host tag instead of "Jakub (host)"; the panel reads "Jakub’s party".
- projects.test.tsx: the sidebar icon test checks Play. The lobby test gives the host both parts, since an empty party no longer dubs alone (that is Singleplayer).
- title-bar-back.test.tsx, solo-editing-bugs.test.tsx: Back and the sidebar mark name Play.
- record-feedback.test.tsx "leaving the recording": leaving the party during Record no longer opens Result (bug found while moving the tests; fixed in App).
- After merging dev (DUB-34, 37, 38): player-progress, table-alignment and playtest-18dec go through Play. The DUB-37 test "relay server and link base are locked while the lobby is open" now checks that the open lobby has no such fields (they live on the Host card). local-multiplayer's "a local lobby shows only its website link" (17 Dec 20:27) becomes: Server address and Copy address as on the canvas, plus Copy browser link (/j/local) while the web app is on.
