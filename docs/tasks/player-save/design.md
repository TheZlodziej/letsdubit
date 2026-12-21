# DUB-55: Players save the party's project

Jakub, 20 Dec 14:34: "allow saving project when you join someone's party in the project export screen (after they play it). The host has to check whether users are allowed to download it or not."

- The host's Export screen, during a party, has a **Players** section with one checkbox: **Players can save the project**. It is off at the start of every game, so nothing leaves the host's computer unless the host ticks it.
- Ticking it packs the party's project as a project file (`<project>.dubit`, the same file as Export project in Projects, DUB-52). Once packed, the status bar says "Players can save the project". Unticking it takes the offer back, also from a player who is getting it.
- Players see it on Result, under Download, below the dubbed video's zip: a row with `<project>.dubit`, "Project file, <size>" and the same **Download** button. The row is there only while the host allows it.
- The project goes only to a player who presses Download (it holds the original video and every take, so it can be large). The button says "Getting 40%" meanwhile. Once it's all in, the desktop app saves it beside the dubbed videos and the status bar says "Saved to <path>", as the zip does; a browser downloads it. A desktop player can then use Import project on Projects.
- The next game (Start recording) takes the offer back and unticks the box. Exporting again keeps it, since the project file doesn't change with the export.
- A player who joins while it's offered sees the row too. A player whose connection drops while getting it presses Download again.
- The dubbed video's zip stays as it is: always sent, not behind the checkbox.

Messages (host and players): `ProjectOffered { name, size }` and `ProjectWithdrawn` from the host to everyone, `WantProject` from a player, then `ProjectFile { file_id, pieces }` and its pieces to that player only, a window at a time as the result goes. An older app ignores them.

Tests: `tests/contract/core_host.rs`, `tests/contract/core_player.rs`, codec-json, `tests/ui/player-save.test.tsx`.

Gameplay test: host and one player (desktop or browser) play a game. On Export the host ticks Players can save the project. The player's Result shows the .dubit row; Download gets it and saves it; Import project on that player's Projects opens it with its lines and takes. The host unticks it: the row goes. Start recording again: the box is off.
