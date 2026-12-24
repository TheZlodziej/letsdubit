# DUB-106: Lines editor buttons, table options and the playhead

Jakub, 23 Dec: "in lines editor, when the window gets too small, replace the labels with icons (characters labels and lines
labels)", "remove duplicate and split line options from table (only table, keep it in the timeline)" and "when the playhead is
on a line and you press on it (to select), instead of going to the beginning of the line do not switch playhead position. if it
is not on the line, then go to the beginning of the line".

- **Icons in a small window.** Merge, Add and Remove over the characters and over the lines keep only their icons when the
  words don't fit on one row. Both rows change together. It goes by the panel's width (530 px, what the longest words need), not the
  window's, as the bar beside the panel resizes it too. The words stay for screen readers and each button's name shows on hover.
  In the smallest window (960 wide) Search and the gaps narrow too, so the buttons stay on one row.
- **The table** has no Split or Duplicate button, and no Duplicate line in its right-click menu. The timeline's right-click
  menus keep Split at playhead and Duplicate line (Duplicate selected). This replaces DUB-88's button.
- **Pressing a line on the timeline** (or Enter on it) keeps the playhead when it's on that line, from its In up to but not
  at its Out, playing or not. Otherwise the playhead goes to the line's beginning. A line pressed in the table, ↑/↓ and
  Previous/Next line still go to the beginning.

## How

- `app.css`: `.editor-lines` is a size container; `.ed-t` is a button's words.
- `Timeline.tsx`: `press` picks the line with `stay` when the playhead is on it.

## Tests

`tests/ui/lines-editor-controls.test.tsx`; the Split and Duplicate tests in `line-editor.test.tsx` and `range-actions.test.tsx`
use the timeline's menu.

## Gameplay test (desktop)

1. Make the window narrow, or drag the bar beside the lines panel left: the words go, the icons stay on one row.
2. Right-click a line in the table: no Duplicate. On the timeline: Duplicate line and Split at playhead.
3. Put the playhead in the middle of a line and press the line on the timeline: it's selected, the playhead stays. Press
   another line: the playhead goes to its beginning.
