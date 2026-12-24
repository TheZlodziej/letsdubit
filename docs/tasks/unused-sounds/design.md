# DUB-110: Projects don't keep files nothing uses

Jakub, 24 Dec: "the project grows up in size a lot. Are you sure when editing it we are keeping only the file we are actually using and the old ones are deleted?"

## What was left behind

- `without-<character>.wav`: the sound without one character's voice, made each time Record opens for a character (about 10 MB a minute of video). Nothing deleted it: not a cut, not making the voices again, not removing the character. Finding the lines again gives characters new ids, so the old files were never written over either. They also went into project files (`.dubit`).
- In `original/`: the last takes when a project has fewer lines than before, and the two voices of overlaps that are gone.

## What happens

- The sound without a character goes in the game's own temp folder (DUB-79), so the project's folder gets nothing, and it goes when the game ends. It was already made anew each time, so nothing is slower.
- When the app starts it deletes the `without-*.wav` files already in projects. An imported project file loses them too, and an exported one never has them.
- Making the original takes deletes the files in `original/` that the new ones don't use.

## Kept on purpose

- `original.<ext>`, the whole video: every cut is made from it, so cut parts can be put back.
- `voices.wav`, `background.wav`, `voices16.wav`, `speech.wav` and the takes in use: one of each, written over or deleted when they're out of date.
