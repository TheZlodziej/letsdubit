# DUB-10: Send line clips to players

Canvas: H4 Lobby ("Clips sent" column) and P2 Lobby / My lines ("Clips downloaded").

## What a clip is

One short video per line: the project's playback copy from 2 s before the line
to 1 s after it, 480p H.264 with AAC, made by the host with ffmpeg and kept in
the project folder (`clips/<line id>.mp4`) so it is made once. The player
rehearses and records against it (recording is DUB-12).

## Flow

- The host's lobby knows the picked project's characters and lines.
- When a character is given to a player who is connected, the host makes the
  missing clips and sends them to that player, one line at a time, in 256 KB
  pieces (the shared chunk format) through the relay to that player only.
- Each clip goes with its line: id, character, text, start and end, and where
  the line starts inside the clip.
- Host lobby, Clips sent: "None", "12 / 31", "All" for each character with a
  player; empty for the host's own characters and original voice.
- Player lobby, You play: under each character, "Clips downloaded" with a bar
  and "12 / 31". Clips are kept in the player's data folder under the party.
- A player who drops out and comes back is sent what they are missing (the
  host forgets what it sent to someone who reconnects and sends again; the
  player keeps any clip it already has with the same checksum).
- A character given to someone else: the new player gets the clips.
- A clip that fails to make (ffmpeg error) is shown as a failed count in the
  host's Clips sent ("3 failed") and not retried until the part changes.

## Not in this task

- Recording against the clips and sending takes back (DUB-12).
- Browsers joining: they get the same clips; storage there is in memory only.

## Core

- `GameMessage::Clip { line: LineInfo, lead_ms, file_id }` announces the
  pieces that follow (`Payload::Chunk` with that file_id).
- `HostSession`: `set_cast(characters, lines)`; `wanted()` lists (player,
  line) pairs not sent yet to a connected player; `send_clip(player, line,
  bytes)` sends the announcement and the pieces and counts it as sent;
  `clip_failed(line)`. The lobby view has per character: sent, failed, total.
- `PlayerSession`: assembles pieces, hands each finished file out as an
  Effect (`SaveClip { line, bytes }`) and counts downloaded per character.
