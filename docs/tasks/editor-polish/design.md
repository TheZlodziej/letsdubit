# DUB-63: Lines editor and list screens polish

Jakub, 21 Dec 03:40, from his play-test list:

- "lines editor auto scroll on play should be an option (or non existant at all...)"
- "lines editor - when selected multiple characters in characters list hide merge with and just say merge selected ({number of characters)"
- "lines editor - splitter between video and line details"
- "lines editor - when saving with ctrl+s, pause the video"
- "lines editor - block only the editor pane. Do not block whole app. Add loading state in the projects list (it should do this in the background)"
- "text color of columns in Library/Projects tab is different (e.g. date column)"

## What changes

1. **Follow playhead.** The timeline bar gets a Follow playhead tick box beside Snap, off by default and kept between
   visits. Off: the tracks don't scroll by themselves while the video plays. Picking a line or moving the playhead
   while paused still brings it into view, as now. On: the tracks follow the playhead while playing, as before.
2. **Merge selected (N).** With two or more characters ticked, a character's right-click menu (list and timeline lane)
   shows "Merge selected (N)" in place of Merge into, and the Merge button under Characters says "Merge selected (N)".
   It merges the ticked characters into the one picked first, as the button did.
3. **Video and line details splitter.** A bar between the video (with its play bar) and the selected line's form,
   "Resize video", dragged or moved with the arrow keys like the other bars. Its size is kept with the others. The line
   form always keeps at least 140 px.
4. **Save pauses the video.** Ctrl+S (⌘S) and the Save button pause the video before saving.
5. **Making the voices covers only the editor.** The "Making the voices" and "Updating project" cover sits over the
   editor pane only (like Making the video without the cut parts), so the sidebar and title bar still work and you can
   go to Projects while it runs. Keys typed outside the editor aren't taken. The Projects list shows the work on the
   project's row as it runs, the same way as Copying files…: the step ("Splitting voices from music…", "Saving each voice…") and the
   percent with a bar, until it's done. The Lobby and Record screens keep the full cover.
6. **Same text colour in every column.** In Projects and Library, every column but the name uses the secondary text
   colour: Projects' Edited was muted and Library's Length was the main colour.

No core or protocol change: the list listens to the `voices-progress` and `voices` events the editor already uses.

Tests: `tests/ui/editor-polish.test.tsx`.

Gameplay test: open a project made with the voice split files. Play: the timeline doesn't scroll; tick Follow
playhead and play: it does. Tick two characters and right-click one: Merge selected (2). Drag the bar under the video.
Play and press Ctrl+S: the video stops and it saves. While Making the voices shows, click Projects in the sidebar: the
row shows the step and percent, and it goes when done. Projects' and Library's columns are all the same grey.
