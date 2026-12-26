# DUB-157: A party's messages, and sending that says what is true

Ten findings of the big test (Jakub, 26 Dec: "lets proceed with next batch", "rest is fine").

**Messages and menus**

- **34** When a party ends, or the next one starts, its messages leave the screen and lose their button. They stay in the bell's list.
- **35** Someone who joins hears only what happens after they joined.
- **29** The host's messages have no Lobby button during a game: it would cancel it.
- **38** Play opens the choice of modes, also when Singleplayer's lobby was open.
- **39** In a Local party, which has no code, a player's menu marks the page they are on, and Back names it.
- **46** Progress shows the host as Disconnected, to the players and to the host, also when the host's lines are done.

**Sending and safety**

- **132** "Sent to the players" shows once every player there has all of it; until then "Sending to the players".
- **133** A dubbed video or project that can't be kept says so ("Your disk is full"). Download tries again. What was half written is removed.
- **129** The server goes on after a connection that failed.
- **130** Limits on what a player sends, far from any normal game:

| What | Limit |
| --- | --- |
| Length of one take | its line and 30 s more |
| Size of one take | the same, 16 bits at 192 kHz |
| Start of a take | at most 10 s from its line |
| Sample rate | 8 to 384 kHz |
| Takes of one player on their way | 1; the app sends them one by one |
| Takes counted for one line | 9 999 |
| Pieces waiting on the host to be sent | 256 (64 MB); a full party needs 224 |
| Players hear how the lobby is | 20 times in a row, then every 0.5 s |
| A player's messages waiting on the server for the host | 6 (1.5 MB) |

The length of the video and the number of players don't matter to them. What is sent between apps and server stays the same, so older apps go on working.
