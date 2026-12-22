# DUB-84: Line ends and picking a part on every track

Jakub, 22 Dec: "lines editor in the timeline the voice lines should also have clear ending to know what to drag for" and
"selecting part of track (for deletion for example) should work on every line not just the "Original" soundtrack (so if i
scroll down i can still do it)".

- **Line ends.** Every line on the timeline has a solid bar in its character's colour at both ends, with a small notch, and
  the pointer turns into ↔ over it. The bar is exactly the part that changes In or Out when dragged (6 px, or a third of a
  short line). The rest of the line still moves it.
- A line is drawn as long as it is, however short: its text no longer makes a short line look longer than it is, which
  put its end in the wrong place.
- **Picking a part.** Dragging across the empty part of any track (each character's and Unassigned) picks a part of the
  video, just as on Original: the picked part covers every track, and Delete, the Delete key and right-click delete it.
  Pressing a deleted part on any track picks it, for Undo delete.
- Dragging across lines doesn't highlight their text.
- A click on a track still moves the playhead, a double-click still adds a line, and dragging a line still moves the line.

## How

`Timeline.tsx`: the pointer handlers of the Original track become one set that every track uses. The click that ends a drag
doesn't move the playhead. The bars are the block's `::before` and `::after` in `app.css`.

## Tests

`tests/ui/timeline-edges-selection.test.tsx`.

## Gameplay test (desktop)

1. Open a project in the editor. Both ends of each line are clear, with and without a voice track behind, in Light and Dark.
   Drag each end: In and Out change. Drag the middle: the line moves.
2. Zoom out until lines are tiny: they still start and end where they should.
3. Scroll the timeline down until Original is out of view. Drag across an empty part of a character's track, press Delete:
   that part is marked. Press it on another track, then Undo delete.
4. Click an empty part of a track: the playhead goes there. Double-click: a line is added.
