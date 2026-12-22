# DUB-79 core

Core sentence: A host can play a game so that its takes live in the game's own temp folder and go when the game ends.

## Acceptance criteria

AC1 Given a project, when a game starts, then a folder named with a new UUID is in temp with the project in its
`game.json`, and the project's folder has no takes.
AC2 Given a game, when lines are recorded, kept, moved, normalized or left for later, by the host or a player, then the
recordings and `game.json` change in the game's folder.
AC3 Given a game, when it ends or another starts, then its folder is gone, but not before an export that uses it is done.
AC4 Given a folder left by a crash, when the app starts, then it is deleted; one whose game is still open stays.
AC5 Given a finished game, when the host goes Back to lobby or closes the lobby, then the game ends and Result goes; a
game that isn't exported says first that its takes are lost.
AC6 Given a project with takes from before, when it's exported as a project file, then they stay out; when its next game
starts, they are deleted.

## Modules touched

Core: `TakeStore` is one game's takes (no project id), `take`, `project_file::packed`. Adapter project-folder: new
`GameFolder`. Desktop: `game_start` and `game_end` instead of `takes_clear`, export. UI: `TakesPort`, App, ExportScreen.
