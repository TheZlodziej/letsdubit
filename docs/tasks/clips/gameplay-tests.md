# Gameplay test: DUB-10

1. Host on Local network with a project that has lines; a second app joins.
2. Give a character to the player. Clips sent goes 0%, then up, then a check mark.
3. The player's You play shows Clips downloaded filling to all.
4. The clips are in the player's data folder, `clips/`, each with its line.
5. The player closes and rejoins: the clips come again and the count is complete.

## Run on 16 Dec (my copy, two desktop apps, local server)

- Voice 1 (3 lines) given to Sam: host showed All, Sam showed 3 / 3 within seconds. Pass.
- Sam's `clips/` had l1, l10, l11 (.mp4 about 250 KB each, .json with the line). l1: 5.08 s at 360p (the playback copy is 360p), line at 1.3 s. Pass.
- No console errors. Rejoin not tried here (covered by the core test).

![Host](host-lobby.png) ![Player](player-lobby.png)
