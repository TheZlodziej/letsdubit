# DUB-79 tests

| AC | Tests |
| --- | --- |
| AC1, AC2 | `client/adapters/project-folder/src/games.rs`: `a_game_keeps_its_takes_in_a_folder_named_with_its_id_until_it_ends`, `only_the_user_can_open_a_games_folder`; `tests/contract/core_take.rs`; desktop `a_players_take_waits_while_the_host_changes_the_takes` (nothing in the project) |
| AC3 | `games.rs`: the folder goes when the game is dropped |
| AC4 | `games.rs`: `leftover_games_are_deleted_but_not_open_ones_or_anything_else` |
| AC5 | `tests/ui/game-folders.test.tsx`, `tests/ui/cancel-game.test.tsx` |
| AC6 | `tests/contract/core_project_file.rs`; `client/adapters/project-folder`: `old_takes_go_and_the_rest_of_the_project_stays` |

Also run by hand on Linux, 22 Dec, in the real desktop app (its commands called from its window): a game started,
a take was saved, played back and exported from the temp folder, `.dubit` had no takes, a second start replaced the
first game, and the folder went on game end, on closing the app, and at the next start after a kill. A second copy of
the app left the open game alone.
