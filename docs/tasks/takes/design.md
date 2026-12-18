# DUB-12: Send takes to the host, progress for everyone

Canvas: P3 Record (player), H5 Session (host progress), P4 Progress (player).

## Flow

- Host, Lobby: Start recording is on once every character has a part (a
  player, the host or the original voice) and every player has all their
  clips. Pressing it tells everyone recording has started and opens Session.
- Host, Session (H5): one row per character: colour, name, player, Kept bar
  "n / N", status (Recording, Done, Away, Original voice). The host's own
  characters have a Record button that opens the same Record screen as
  dubbing alone (DUB-11), so the host's takes land in the project directly.
- Player: when recording starts, Record in the sidebar opens P3 Record with
  only their lines, each played from its clip. Recording, listening, moving
  the take and keeping work as in DUB-11.
- When a player keeps a take (it is kept when they go to the next line, as
  in DUB-11), the take goes to the host: the line, where it starts in the
  video, and the WAV in 256 KB pieces. Re-recording and keeping again sends
  it again and replaces the host's copy.
- The host saves it as that line's kept take in the project, exactly like a
  take recorded alone, and counts it.
- Everyone's progress: the lobby message carries kept counts per character,
  so the host's Session and the player's cast table (Kept column) update as
  takes arrive.

## Not in this task

- Activity log on Session, and End recording (export is DUB-13).
- Browsers recording (they get no clips store yet).

## Core

- `LobbyState` gains `recording` and each `Role` gains `kept` (both absent
  in older messages).
- `GameMessage::Take { line, start_ms, file_id }`, player to host, then
  pieces.
- `HostSession`: `start_recording`; `set_kept(line ids)` and `kept(line,
  on)` for the host's own takes; a `TakeSink` saves takes from players; only
  a line of a character that player plays is accepted.
- `PlayerSession`: `send_take(line, start_ms, wav)`; `recording` in the view.
