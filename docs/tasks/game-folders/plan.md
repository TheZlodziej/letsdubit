# Plan: DUB-79 game folders

| Module / file | Change |
| --- | --- |
| client/core/src/ports, take.rs | `TakeStore` methods lose the project id: a store is one game's takes. `start_over` goes |
| client/core/src/project_file.rs | `packed` leaves takes out |
| client/adapters/project-folder/src/games.rs (new) | `GameFolder::start(temp, id, project)`, implements `TakeStore`, deletes itself when dropped; `remove_leftovers(temp)` |
| client/adapters/project-folder/src/lib.rs | `TakeStore for ProjectFolder` goes; `drop_old_takes` |
| client/desktop/src-tauri | `AppState.game` holds the current `GameFolder`; `game_start`, `game_end`; exports hold on to the game they read |
| client/ui | `TakesPort.start` / `end` instead of `clear`; ending on Back to lobby, cancel, Stop dubbing and closing the lobby |
