# Gameplay test: DUB-56

A project where two characters talk over each other, with music under them.

1. Settings, Lines recognition: download what's left (the voice split files, 260 MB).
2. Singleplayer: record every line of one character, leave the other on Original voice. Export.
   - The first Export says "Splitting voices from music", then "Saving each voice", before "Exporting".
   - The project folder has `original/` with one WAV per line; play two that overlap: each holds one character.
   - The exported folder has `voices/<Name>, Original voice/` for the character nobody recorded.
   - No Original voices slider. Both characters are listed with Mute.
   - In the dubbed video: the music carries on under every take; the dubbed character's original voice isn't heard,
     also not in the second before and after their lines; the other character is heard whole where they talk over
     the take.
3. Export again: no "Splitting voices from music" or "Saving each voice" this time.
4. Mute the Original voice character, Export: their lines are silent, the music stays. Open Export again: still muted.
5. Unmute them, mute the dubbed character, Export: neither that character's takes nor their original voice is heard.
6. Cut the end off the video in the editor, Export: it splits again and the sound matches the picture.
7. Remove the voice split files (or a fresh install without them), Export: the slider is back with a line about the
   voice split files, it works as before, and
   turning the original down no longer reaches into the other character's line.
8. A party with a browser player: the exported video the player gets sounds the same as the host's.
