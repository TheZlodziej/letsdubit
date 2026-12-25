# DUB-147: full names in the timeline

Jakub, 25 Dec: "timeline in lines editor - the people column should be resizable or full character name on hover should appear". Both.

- The names' right edge is a bar like the editor's others, in the stronger line colour so it's seen. Drag it, or focus it and use the arrow keys. It stays put while the tracks scroll.
- 180 px as before until it's resized, then 140 to 400 px. The width is kept, for every project, as the editor's other sizes are.
- The bar is grabbed from the names' side only, so the In edge of a line at 0:00 can still be dragged.
- A cut-off name shows in full on hover, as the app's other hints do; a name that fits shows nothing.

Findings 96 and 172 (the Name column's edge) are about the Projects table, not this one, and are not part of this task.

Tests: `tests/ui/names-in-timeline.test.tsx`.
