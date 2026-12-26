# DUB-171: Mouse cursors

Jakub, 26 Dec: "We want to improve cursor icons: add the resize east/west north/south cursor icon for resizable panels, add click on clickable elements (unless they are disabled then do regular mouse). add unavailable cursor icon on blocked elements, add cursor text icon for input elements." He then approved the three additions marked *.

| Where | Cursor |
|---|---|
| Anything that isn't one of the below, text too | Regular mouse |
| Buttons, links, ticks, switches, sliders, colours, rows that a click picks, a video that a click plays | Hand |
| The same when greyed out* | Regular mouse |
| Record's tracks while recording, when a click on them does nothing | Regular mouse |
| Options that can't be picked, such as a project whose voices are out of date*; Download with nothing to download yet (DUB-120) | Unavailable |
| Files dragged over the browser player's page, which takes none* | Unavailable |
| Fields you type in, with the icon and the space around the text | Text |
| Bars between panels, the Name column's edge, the timeline names' edge | Resize ↔ or ↕ |
| Lines on the timeline* | Open hand, closed while dragged; the move cursor since [DUB-179](../move-cursor/design.md) |
| Status bar messages that don't fit* | Open hand, closed while dragged |
| Rows of Projects and Library, which only a double-click opens* | Regular mouse; the hand on their buttons |

- One block in `app.css` sets it by what an element is (`button`, `input`, `:disabled`), not by class, so new buttons and fields get it by themselves.
- While something is dragged its cursor stays, wherever the pointer goes, until the button is let go (`components/holdCursor.ts`).
- Unchanged: the copy sign on values a click copies, ↔ on the ruler and on a line's ends, the text cursor on tracks where a drag picks a part, and no cursor over a full screen video at rest.
- In the desktop app the system draws the cursor while a file is dragged over the window, so the app can't show Unavailable there.
- Replaces the hand on rows of Projects and Library (22 Dec 19:21).

Tests: `tests/ui/mouse-cursors.test.tsx`; three older ones that named the old rules follow the new ones.
