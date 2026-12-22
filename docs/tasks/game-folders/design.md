# DUB-79: Each game's takes in a temp folder of its own

Jakub, 22 Dec 04:04: "I dont like that takes are stored in project's folder. I'd rather each game had it's own uuid and
the game's file and metadata would be stored in there. It should be stored in temp and removed once the game ends."

A game is one play session of a project, singleplayer or party.

- Starting a game gives it a UUID and a folder in the system's temp folder: `letsdubit-game-<uuid>/`. It holds
  `game.json` (its project, and every take's times and settings) and `takes/<line>.wav`, with the recordings as they
  were made in `takes/raw/`. The project's folder gets nothing.
- The folder is deleted when the game ends:
  - Back to lobby on Result,
  - Cancel the game, or Stop dubbing in singleplayer,
  - closing the lobby,
  - starting another game,
  - closing the app.
- End recording and Finish don't end the game: Result still needs the takes, to export and to export again. An export
  that runs when the game ends finishes first.
- After a crash the folder is left over. The app deletes leftovers when it starts. A second copy of the app that is
  open doesn't lose its game: each game keeps a file in its folder locked.
- On Linux and macOS only the user can read the folder, since the temp folder can be shared.

## What changes on screen

- Back to lobby on Result takes Result away; before, its tab stayed in a party and Back led there in singleplayer. If the
  game isn't exported yet it already asked; now it adds "Its takes are lost."
- Closing the lobby after a game asks first, also with nobody connected, and says the game's takes are lost.
- Stop dubbing said "Kept takes stay in the project." It says "The takes so far are lost."

## What was in projects

- Nothing usable is lost: every game already started by clearing the project's takes (17 Dec), so takes in a project
  could not be opened again.
- Takes in a project from before stay until its next game starts, which clears them, as before.
- Project files (`.dubit`), exported or sent to players, no longer hold takes. The dubbed video and its voices come from
  Export, as before.

## Not here

A player's clips and result keep their folders in the app's data: they aren't in a project.
