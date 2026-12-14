# Results: Line editor

Checked 2026-12-14 in a copy of the desktop app built from this branch, with its own profile, on the 10-minute test video (screens/editor-dark.png):

- Add character twice, named Vela and Bolt; lines added at 0:12.4 (Bolt) and 0:15.0 (Vela), 2 s long, listed in time order.
- Dragging Vela's block 40 px moved it 1 s (0:16.0–0:18.0); dragging its right edge set Out to 0:18.5; clicking the track at 10 s moved the playhead there.
- Save, back to Projects: the row shows 2 characters and 2 lines; reopening shows the same lines.
- Removing Bolt asks first (screens/remove-character-dark.png). Play line plays 0:16.0 and stops at 0:18.5.
- No page errors.

Found and fixed during the check: the 16:9 video pushed its controls and the selected line out of an 800 px high window. The video now takes 40% of the side (stylesheet test).
