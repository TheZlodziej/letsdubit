# Gameplay test: DUB-56

A project where two characters talk over each other, with music under them.

1. Settings, Lines recognition: download what's left (the voice split files, 260 MB).
2. New project from that video: after the lines are found its row says "Splitting voices from music", then "Saving
   each voice". The project folder then has `original/` with one WAV per line; play two that overlap: each holds
   one character.
3. In the editor, merge two characters and merge two lines, then wait a moment: `original/index.txt` lists the merged
   line once, under the kept character.
4. Singleplayer: record every line of one character, leave the other on Original voice. Export.
   - Export goes straight to "Exporting": the voices are there already.
   - The exported folder has `voices/<Name>, Original voice/` for the character nobody recorded.
   - No Original voices slider. Both characters are listed with Mute.
   - In the dubbed video: the music carries on under every take; the dubbed character's original voice isn't heard,
     also not in the second before and after their lines; the other character is heard whole where they talk over
     the take.
5. Mute the Original voice character, Export: their lines are silent, the music stays. Open Export again: still muted.
6. Unmute them, mute the dubbed character, Export: neither that character's takes nor their original voice is heard.
7. Cut the end off the video in the editor, Export: the voices are split again (in the background after the cut, or
   by Export if it comes first) and the sound matches the picture.
8. An older project (made before this): open its lines, wait, and `original/` appears; or just Export, which says
   "Splitting voices from music" first.
9. Remove the voice split files (or a fresh install without them), Export: the slider is back with a line about the
   voice split files, it works as before, and
   turning the original down no longer reaches into the other character's line.
10. A party with a browser player: the exported video the player gets sounds the same as the host's.
