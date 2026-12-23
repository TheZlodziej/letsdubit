# DUB-94: No line editing in a game

Jakub, 23 Dec: "Remove edition of lines in singleplayer game (and code related to that)".

## What happens

- Record no longer changes a line. The Line start and Line end handles on the Subtitles track (DUB-29) go, with dragging, their ← → keys, and saving to the project's script.
- The same screen records the host's own lines in a party, so the handles go there too. Players in someone else's party never had them.
- Lines are changed in the line editor only (Projects, then Edit).

## What stays

- Moving your take earlier or later: that moves the recording, not the line.
- Pressing the tracks moves the playhead, now also where the handles were.
- "Times changed, record again": the state a take gets when its line's times no longer match, worked out in the core.
