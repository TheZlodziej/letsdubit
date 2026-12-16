# Results: Line editor

Checked 2026-12-14 in a copy of the desktop app built from this branch, with its own profile, on the 10-minute test video (screens/editor-dark.png):

- Add character twice, named Vela and Bolt; lines added at 0:12.4 (Bolt) and 0:15.0 (Vela), 2 s long, listed in time order.
- Dragging Vela's block 40 px moved it 1 s (0:16.0–0:18.0); dragging its right edge set Out to 0:18.5; clicking the track at 10 s moved the playhead there.
- Save, back to Projects: the row shows 2 characters and 2 lines; reopening shows the same lines.
- Removing Bolt asks first (screens/remove-character-dark.png). Play line plays 0:16.0 and stops at 0:18.5.
- No page errors.

Found and fixed during the check: the 16:9 video pushed its controls and the selected line out of an 800 px high window. The video now takes 40% of the side (stylesheet test).

## Round 2: Jakub's feedback (14 Dec)

Checked in a copy of the desktop app built from this branch (screens/editor-round2-dark.png, track-menu-dark.png, projects-pictures-dark.png):

- Projects rows show a picture from each video (6 of 6 ready rows).
- The Original track draws the video's sound (30 001 values for 10 minutes).
- No project name field in the editor; rename stays in the row menu.
- Dragging the splitter between the lists and the video made the lines panel 620 px; the three sizes are kept between visits.
- Ctrl + wheel on the timeline zoomed 40 → 50.
- Right-clicking Bolt's track at 0:20 opened our menu; Add line here added a Bolt line at 0:20. Dragging that block up one track gave it to Vela.
- Merge joined line 1 with line 2 (texts one after the other).
- Character colours are colour pickers; the volume slider sets the video's loudness.
- No page errors.

Found and fixed during the check: the splitters shared a class name with the setup form's layout, which stretched the bar above the timeline into an empty gap. Renamed, with a stylesheet test.

Not reproduced: sound missing after rewinding. Sound kept playing after seeks, ruler clicks, Previous line and seeking to 0, including on a copy of Jakub's own video.
