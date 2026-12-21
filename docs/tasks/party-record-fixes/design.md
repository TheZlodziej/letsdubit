# DUB-54: A player's Record shows characters, its live waveform matches the saved take, and Progress counts every take

Jakub, 20 Dec, after a play test:

1. "missing character filter in desktop app and the colors are not different (when joining someone else's lobby)"
2. "The preview waveform is different from when you stop recording."
3. "When I was in progress screen it said that I did 6/7 lines and when i clicked record your lines it showed that all of them were done..."

## 1. No character filter, one colour (players)

**Why.** A player's Record is built from the clips the host sent. It had no characters at all (`characters: []`), so it showed no filter, no character name on each line and no character colour. Each clip's line carried the host's id for its character, which the player can't match to anything: players know characters only by name (roles, clip counts).

**Fix.** The player's session saves each clip under its character's name (the Clip message already carries it; `ClipStore::save` takes it). Record gets the player's roles and makes its characters from the ones its clips name, with their colours. Only names and colours feed Record, so kept counts changing don't reload it.

## 2. Live waveform differs from the saved one

**Why.** While recording, Your take drew the mic meter's level: the RMS of each moment, times 5, so talking fills the meter. Once saved, the take's waveform is the loudest sample of each 1/50 s. Two different measures, so the bars jumped when recording stopped.

**Fix.** The mic reports the loudest sample with each level (`onLevel(level, peak)`). The live waveform draws the peaks, the meter keeps the level.

## 3. Progress 6 / 7 while Record had all 7 kept

**Why.** Found by reading the host's code (not reproduced in a live game). The host's Progress counts kept lines in the party's session. Two things could drop a player's take from it:

- When the host kept a take of their own, the app read the kept lines from the project folder and then replaced the session's list with them. A player's take that the session kept between that read and the replace was dropped from Progress.
- The host's own takes (app commands) and the players' takes (the party's session) are saved on different threads. Each reads the takes file and writes it back, so one could undo the other, and the take was lost from the export too.

**Fix.** Every change to a project's takes holds one lock, so they take turns. Keeping the host's own take adds just that line to the session. Picking the cast reads the kept lines inside the session, after any take it is saving.

## Tests

- `tests/ui/party-record-fixes.test.tsx`: a player's Record (browser and desktop) shows each line in its character's colour and filters by character; the live waveform draws peaks; the browser mic reports the peak.
- `tests/contract/core_player.rs` › `a_saved_clip_names_its_character`.
- `client/desktop/src-tauri/src/main.rs` › `a_players_take_waits_while_the_host_changes_the_takes`.

Each fails without its fix.
