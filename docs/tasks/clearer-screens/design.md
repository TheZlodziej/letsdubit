# DUB-152: clearer screens and wording

Eight of the test findings of 24 December (numbers in brackets). No button is added.

| Finding | Now |
|---|---|
| Progress: what comes next (42) | Record your lines is the bright button until the host's lines are done, then End recording. A character is "To record" until its first take is kept |
| "Everyone has a part" (109) | "Everyone has a character" |
| Notifications are cut off (108) | The title and the text take as many lines as they need. A window's title stays on one line, whole on hover (Jakub, 22 Dec 18:50) |
| Several names for one thing (111) | See below |
| "Ola go back" (112) | "Ola goes back" for one player |
| The title on Record and Result (113) | It names the page: Progress, Record, Result. The lobby keeps "Lobby KXR-428" |
| Sentences that mislead (114) | See below |
| Use default leaves the error (100) | "Can't reach this server" goes once another server is filled in, also by Use default |

Notifications are in the window's top right corner, just below the top bar (Jakub, 26 Dec: "on top right (in the corner) not in the same line as the bell icon"). On Windows and Linux they were under the bell, left of the window's buttons; on a Mac and in a browser they were at the edge already. The bell's own list still opens under the bell.

Names (111):

- **Singleplayer**, not Dub alone, everywhere (Jakub, 25 Dec: "name all of them Singleplayer"): also the title while you record alone, and "You can go on in Singleplayer" when the server is lost.
- **Remove**, not Disconnect, for a player on Local server; it asks the same question as the lobby.
- **Unfinished**, not Stopped, for a project whose making was stopped.
- **Change video**, not Replace, for a video file too (Jakub's words for the link).
- Server address and Websocket address both stay: Jakub named both (17 Dec 00:47 and 20:23), and Local server shows the websocket address next to the website address.

Sentences (114):

| Was | Now |
|---|---|
| Finished parties show up here. | Exported videos show up here. |
| Players can save the project | Players can save the project file |
| Saved; the cut parts are gone | Saved; the marked parts are deleted |
| "Lobby HCE-346" in a Local party's messages | Nothing |
| Download the models in Settings to keep voices that talk over each other apart. | This turns the music down too. Download the models in Settings to keep it as it is. |

Left out, by Jakub's answers of 25 Dec:

- 19, Play's server fields under Advanced: "don't do that one".
- 97, a question before Regenerate replaces the Computer ID: "not needed", unless it breaks a running party. It doesn't. The ID is only sent once, when a lobby is made, and the server doesn't use it. A dropped connection and Open again use the lobby's code and its own secret token.

Tests: `tests/ui/clearer-screens.test.tsx`, `tests/ui/clearer-lobby.test.tsx`, `tests/ui/consistent-names.test.ts`.
