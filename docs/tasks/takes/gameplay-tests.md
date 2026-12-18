# Gameplay test: DUB-12

1. Host on Local network with a project; a second app joins. Give one character to the player, one to the host, one to Original voice.
2. Start recording turns on once the player has all their clips. Press it: the host sees Progress.
3. The player's Record opens: their lines, each playing from its clip at the line.
4. The player records a line and presses Next line. The host's Progress counts it and the take is in the project's takes, kept.
5. The host presses Record on their own row and records their lines.

## Run on 16 Dec (my copy, two desktop apps, local server)

- Start recording turned on after Voice 1's clips reached Sam ("Everyone has a part"). Pass.
- Progress: Voice 1 Sam, Voice 2 Jakub (you) with Record, Voice 3 Original voice. Pass.
- Sam's Record played the clip at 0:01.3 with the line's subtitle. Sam recorded l1 and kept it: the host's project got `takes/l1.wav`, kept, starting at 1304 ms. Pass.
- Found and fixed: the kept count ran into the Status column.
- Host's Record opens the project's lines (all of them; filtering to the host's own characters is left for later). No console errors.

![Host progress](host-progress.png) ![Player record](player-record.png)
