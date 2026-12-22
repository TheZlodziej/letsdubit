# DUB-88: Duplicate, and acting on the lines in a picked part

Jakub, 22 Dec: "lines editor - duplicate button", "reomve "move playhead here" option in context menu", "when you
selecting a range, show only range context menu" and "add option to remove lines in selected range too (selection should
select lines and add options like merge to person 3 and other options)".

- **Duplicate.** The editor showed no button twice, so this is a new button: a copy icon under Lines, between Merge and Add
  (its name shows on hover; as text it would push the buttons onto a second row), and Duplicate line (Duplicate selected with several) in both right-click menus. The copies go right after the last of
  the copied lines, with the gaps between them kept, so they don't hide under the originals; with no room before the
  video's end, they go right before the first. The copies are then the selected lines. Ctrl+Z undoes it in one step.
- **A picked part selects its lines.** Dragging across a track ticks every line the part touches, on every character's
  track, as the picked part covers all tracks. Lines the search hides are left out, as everywhere. The list, its buttons and
  the menus act on them. Letting go of the part (a press elsewhere, Escape, Delete) unticks them. When none of its lines are
  selected any more (merged, removed), the part goes too.
- **Only the range menu.** A right-click anywhere inside the picked part, on a line or on Original too, shows only:
  Delete 0:02.0 to 0:07.0 (the video), Move to, Duplicate selected, Merge selected, Remove selected. With one line, Duplicate
  line and Remove line; with none, only Delete. On a deleted part inside it, Undo delete too.
  Outside the part the usual menus show, without the part's Delete.
- **"Merge to person 3"** is Move to › Person 3, the name this already has for one line. It moves all the selected lines,
  from the list's and the timeline's line menu too when the line right-clicked is one of them.
- **Move playhead here** is gone from every menu; a click does that. On the ruler, where it was the only item, a
  right-click outside a picked or deleted part shows no menu.
- The Delete key with a part picked deletes that part of the video, as before, never the selected line as well.

## How

- `script.ts`: `duplicateLines`, made of `copyLines` and `pasteLines`.
- `Timeline.tsx`: `pickLines` tells the editor which lines a part holds; one `rangeMenu` is used by every track.
- `EditorScreen.tsx`: `moveTo` and `duplicate` take several lines.

## Tests

`tests/ui/range-actions.test.tsx`.

## Gameplay test (desktop)

1. Pick a line, press Duplicate: a copy is right after it, and selected. Ctrl+Z takes it away.
2. Drag across a track over lines of two characters: they're outlined on the timeline and ticked in the list.
3. Right-click inside, on a line, on an empty track and on Original: the same range menu each time.
4. Move to › another character: they all move. Merge selected and Remove selected work on them; Remove asks first.
5. Right-click outside the part: the usual menus, without Move playhead here.
