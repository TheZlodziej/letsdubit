# Plan: Send line clips to players (DUB-10)

| Module | Change |
| --- | --- |
| client/core game, ports | `LineInfo`; `GameMessage::Clip` announces a clip's pieces; `ClipStore`; `Media::clip` |
| client/core host | `set_lines`, `wanted`, `send_clip` (announcement and 256 KB pieces to that player only), `clip_failed`; clip counts per character in the view; a returning player is sent everything again |
| client/core player | `with_clips(store)`; assembles pieces from the host, saves finished clips, counts them per character |
| client/adapters ffmpeg | `clip`: 480p H.264 + AAC of a span |
| client/adapters project-folder | `ClipFolder`: `<line>.mp4` and `<line>.json` (line, lead) |
| client/adapters codec-json | `clip` message; `clips` in the lobby view and the player view |
| client/desktop | `host_set_cast(cast, project)` loads the lines; a clip maker thread makes the wanted clips (cached in the project's `clips/`) and hands them to the host session; the player keeps clips in `<data>/clips` |
| client/ui | Clips sent column (None, n / N, All, n failed); Clips downloaded bar under each of the player's characters |

Deviations:
- Clips start 2 s before the line and end 1 s after it.
- Browsers joining get the clip messages but keep nothing yet (no store there); recording in the browser comes with DUB-12.
