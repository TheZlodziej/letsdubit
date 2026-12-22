# DUB-89: One download per player, and a red way out of the party

Jakub, 22 Dec: "when player presses download, allow downloading only once (unless host regenerates it or the download fails)" and "leave/close lobby button should be red and clear".

## Download once

Both rows on a player's Result, the zip and the project file, work the same:

- Download works once. While it saves the button is off; once saved it is off, has a check and says Downloaded.
- A save that fails says why in the status bar, as before, and Download works again. A project file that didn't arrive whole can be asked for again, as before.
- It works again when the host makes a new one: exports again (the zip), or unticks and ticks "Players can save the project" (the project). The next game starts clean.
- While the host exports again, the last video goes away and Result says "Waiting for the host to export".

The player's session (`client/core` `PlayerSession`) remembers it, not the screen, so going to the lobby and back doesn't bring the button back. The desktop app and the browser client tell the session once the save worked; the view carries `downloaded` for the zip and `projectFile.downloaded`.

The host sends the zip and the offer again to a player who reconnects. That isn't a new one: a zip with the same bytes as the downloaded one stays downloaded, and so does an offer with the same name and size. No protocol change.

Limits: leaving the party and joining again starts a new session, so Download works again. A browser never tells a page that its download failed or was cancelled, so there it counts once the browser is handed the file.

## Leave party and Close lobby

The door icon on the code's row was a plain button beside Copy, which has the same shape. Now it's solid red with a white icon (`btn del`, the red of Remove player and of Close the lobby's own question), for the host and for players. It stays an icon with no label, as Jakub asked on 19 and 20 Dec; the name and the hover title are still Close lobby and Leave party.
