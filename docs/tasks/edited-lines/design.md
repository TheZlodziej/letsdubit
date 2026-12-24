# DUB-122: dubs match the lines and the video

Findings 149, 150, 151 and 9 of the bug hunt. Jakub, 24 Dec: "I dont think editing a project when you are playing should be allowed?" and, asked about locking it only while recording: "Yes. and start implementing".

## Locked while it's recorded
- From Start recording until the recording ends, the party's project can't be edited, cut, renamed, regenerated or deleted. In Projects those are off, with why in the hover text, as while its voices are made. An older notification's Edit leads to Projects. The app refuses the change too, whatever asked for it.
- The projects folder can't be changed during a recording either.
- Other projects stay editable, and so does the party's project while everyone is in the lobby.

## Lobby edits reach the players (151, 9)
- When the party's project is saved or cut, the host compares the lines. Clips of lines whose time, words or character changed are made and sent again. Start recording waits for them, as for any clip.
- A renamed character's clips are sent again: players keep clips under the character's name.
- A clip that was being made when its line changed is thrown away and made again.
- Each player is told which lines are theirs (`your_lines`) after a change, when they come back and when the host comes back. They drop the clips of any other line, so a line that moved to another character no longer stays with the old player. An older player ignores the message.
- A project being cut can't be picked in the lobby until the cut is done. Then its lines are read again.

## Clips for changed times and cuts (150)
- The clip's file name has the line's times, so new times mean a new clip; the line's older clips are deleted.
- A cut deletes every clip made from the old video, and all of them are sent again.

## Sound that starts late or has gaps (149)
- FFmpeg fills the silence wherever sound is read from the video: the waveform, finding lines, splitting voices, the clips and the dub.
- Gaps from 20 ms up are filled. With FFmpeg's own 100 ms, a video joined from many pieces still drifted by up to 0.09 s.
- A project made before this has its lines and voices found too early. Regenerate, All puts them right; it reads the sound from the video again.

Tests: `tests/contract/core_host.rs`, `tests/contract/core_player.rs`, `tests/ui/edited-lines.test.tsx`, and unit tests in the FFmpeg, project folder and JSON adapters and in the desktop app.
