# DUB-127: The finished video and Result

Jakub, 24 Dec: "Lets do them in batches. That apply to the same part of the app." This batch is the finished video and Result: findings 59, 60, 61, 62, 65, 131, 155, 156, 180 and 184 of the tests of 24 December.

## What happens

| Finding | Before | Now |
| --- | --- | --- |
| 156 | Original voices that stay in the video start 30 to 350 ms late: the first syllable is missing | They start where the voice does, and never inside another line that is spoken alone |
| 155 | Where two people talk at once, the dubbed one's own voice is still heard and the other loses up to a second | The dubbed one is silent and the other whole, all through the overlap |
| 59 | A player who left isn't in the cast on Result and in Library, though their voice is in the video | They stay in it, if a take of theirs is |
| 60 | The cast on Result changes while the host hands out characters for the next game | It stays that game's, for the host and the players |
| 180 | A game played alone is exported without the player's name | Their name is in the cast and the voices folder |
| 61 | Changing Destination for one export changes the Library folder in Settings | It's for that game's exports only |
| 62 | An export that is cut off leaves half-made files | They are deleted when the app closes or starts next |
| 131 | The last game's video takes players from Record to Result | Start recording waits for the export (Jakub, 25 Dec), and a video that comes during a recording doesn't open Result |
| 65 | The player's time and volume can't be read in the light look | They have the look's own text colour |
| 184 | Play in the Exported message does nothing with Library open | It plays the video |

No new buttons and no new texts. Start recording says what the export says on Result: "Exporting 40%".

## How

- **Where a voice is heard.** Whisper times a word late and never two at once. The voice detection (pyannote) gives turns that are a few hundredths off and do overlap. `original::heard` widens each found span to the turn around its first and last word. A span goes into another character's only where both have a turn, and at most half way to the same character's next line.
- **Older projects** keep their voices as they are. They get it when their voices are made again (Regenerate voices). `speech.txt` starts with `heard` once its spans are widened; older versions skip that row.
- **Who played** is kept by the host's session: who recorded each line's kept take, and the cast as it was when recording ended. Two people on one character are "Ola, Kai". Players get it as a message of its own (`played`), so older apps still understand the rest. With an older host a player's Result shows the lobby's cast, as before.
- **A cut-off export:** a note in the app's data says where the running export is made and which one it replaces. The app cleans up there when it closes and when it starts. If it was cut off between moving the last export aside and putting the new one in its place, the last one is put back.

Limits: when the next recording starts, players lose the last video unless they saved it with Download, as decided on 17 December.

Tests: `tests/ui/finished-video.test.tsx`, `tests/contract/core_original.rs`, `core_kept.rs`, `core_speech.rs`, `core_host.rs`, `core_player.rs`, `client/adapters/codec-json/src/lib.rs`, `client/adapters/project-folder/src/lib.rs`, `client/desktop/src-tauri/src/export.rs`.
