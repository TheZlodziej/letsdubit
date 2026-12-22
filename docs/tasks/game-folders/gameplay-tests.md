# Gameplay test: DUB-79

Keep the system's temp folder open (`%TEMP%` on Windows).

1. Singleplayer: Start recording. A `letsdubit-game-<uuid>` folder appears. Record two lines: they are in its `takes/`,
   and the project's folder has no `takes`. Listen, Retake, Take start and Normalize loudness work.
2. Finish, Export, Export again: both have the takes. Back to lobby: the folder is gone and so is Result.
3. Again, but press Back to lobby without exporting: it says the takes are lost. Cancel keeps the folder.
4. Party with one player: both record, End recording, Export: both voices are in the video, and the player gets it.
   Start another game: the first folder is gone, a new one is there.
5. Cancel the game: the folder is gone.
6. End the app from Task Manager during a game: the folder stays. Start the app: it's gone.
7. With a game open, start a second copy of the app: the game's folder stays.
