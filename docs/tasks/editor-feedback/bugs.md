# Solo editing bugs (test round, 16 Dec)

Jakub asked (16 Dec, 09:52) for three independent testers on solo editing, then each problem as a bug task, fixed one by one. Three agents tested separate copies of the app: the lines list and detail pane, the timeline and characters, and deleting parts and saving. Every bug below was reproduced by its tester. Each fix gets a regression test in `tests/ui/solo-editing-bugs.test.tsx` that fails without it.

Repro steps start from: Projects > Edit "Three voices" (10 lines, 3 characters, 33 s), window 1280×800.

| Bug | Severity | Problem | Repro | Status |
| --- | --- | --- | --- | --- |
| B1 | major | The editor plays an old cached video after a delete was saved while away from the editor | Delete a part, Save, leave during "Making the video…", reopen: video longer than the timeline | Fixed |
| B2 | major | Closing the window loses unsaved changes without asking | Mark a delete, click the window's X | Fixed |
| B3 | minor | The Save question shows wrong new times for shortened lines | Delete 0:12–0:17 and 0:17.5–0:21, Save: line 7 shows 0:21.0–0:22.1, saved as 0:12.0–0:13.1 | Fixed |
| B4 | minor | The preview plays a short bit between two deletes that saving removes | Same deletes, play from 0:11: plays 0:17–0:17.5 | Fixed |
| B5 | minor | A picked range stays after Save and after Discard | Mark a delete, pick another range, Discard: range still there | Fixed |
| B6 | minor | A picked deleted part stays picked after clicking a line, so Delete brings it back | Mark, click it on Original, click a line block, press Delete | Fixed |
| B7 | minor | Leaving mid-save warns that changes will be lost (they aren't), and the progress box covers the warning | Delete and save, click Projects in the sidebar while the video is made | Fixed |
| B8 | minor | Deleting almost everything only fails after the "can't be undone" question | Delete from the start to 0:12, from 0:12.5 to the end, Save, Delete and save | Fixed |
| B9 | cosmetic | After deleting a picked range the playhead stays inside it, showing a removed frame | Drag-pick 0:10–0:14, press Delete | Fixed |
| B10 | cosmetic | Host a party isn't marked in the sidebar on its own page | Click Host a party | Fixed |
| B11 | major | Remove N / Merge N act on ticked lines the search hides | Tick lines 2 and 4, search "voice 3", press Remove 2: lines 2 and 4 go | Fixed |
| B12 | major | ↑/↓ and Shift+click ignore the search | Search "voice 3", pick line 3, press ↓: hidden line 4 is picked | Fixed |
| B13 | major | Remove/Merge act on the picked line when one other line is ticked | Pick 2, Ctrl+click 4, Ctrl+click 2: Remove removes 2, not ticked 4 | Fixed |
| B14 | minor | A plain checkbox click ticks the picked line too | Pick line 2, click line 4's checkbox: 2 and 4 ticked | Fixed |
| B15 | minor | Ticks stay on lines Ctrl+Z removed; Merge 2 then does nothing | Add a line, Ctrl+click line 3, Ctrl+Z | Fixed |
| B16 | major | Merge can make a line over 500 letters, which can't be saved or typed into | Long (91 lines): Tick all, Merge 91, Save | Fixed |
| B17 | minor | The Lines toolbar, Search and volume are clipped at 960×600–1000×650 | Resize to 960×600, open the editor | Fixed |
| B18 | cosmetic | A long unbroken word runs past the video in the subtitle | Type 500 "W"s into a line | Fixed |
| B19 | cosmetic | Focus ring stays on the clicked row while ↑/↓ pick other lines | Click line 1, press ↓ twice | Fixed |
| B20 | major | Ticks stay on characters that were merged or removed; Remove 2 removes 1 | Select Voice 2, tick Voice 1 and 3, timeline "…" on Voice 1 > Merge into > Voice 2 | Fixed |
| B21 | major | A plain character checkbox click ticks the selected character too | Select Voice 2, click Voice 1's checkbox: both ticked | Fixed |
| B22 | major | At the smallest window (960×600) the video pane runs off the right edge | Resize to 960×600 | Fixed |
| B23 | minor | Timeline and video-pane resizers have a dead zone after going past their limit | Drag the timeline bar up past its limit, then down | Fixed |
| B24 | minor | Overlapping blocks on one track: dragging the hidden edge moves the other line | Move "Quiet, robot…" onto Voice 3 over the next line, drag its right edge | Fixed |
| B25 | minor | Right-click on a line moves the playhead, but Split at playhead splits at the old spot | Click ruler at 0:11, right-click "You do not have hands", Split at playhead | Fixed |
| B26 | minor | Right-clicking the ruler moves the playhead at once | Playhead at 0:03, right-click the ruler at 0:20 | Fixed |
| B27 | minor | A character called "Unassigned" or "Original" breaks lane menus | Rename Voice 3 to Unassigned, right-click the gap above the real Unassigned track | Fixed |
| B28 | minor | Enter on a focused line block doesn't pick it | Tab to a line block, press Enter | Fixed |
| B29 | minor | Focus is lost after closing a menu or submenu with the keyboard | "…" with Enter, ↓↓ to Merge into, →, ←: focus on the page | Fixed |
| B30 | minor | Each colour-picker change is its own undo step | Drag inside the colour picker, then Ctrl+Z | Fixed |
| B31 | minor | Scrubbing past the timeline's edge jumps | Drag on the ruler to the right edge | Fixed |
| B32 | cosmetic | The Characters table shows under 3 rows; the first ruler label is clipped; lanes end early at minimum zoom | Default window; zoom out fully | Fixed: three rows show. The clipped first ruler label and the lanes ending at the video's end at minimum zoom are left as they are |

Questions for Jakub (not bugs; left as they are unless he says otherwise): the Delete key un-deletes a picked deleted part; Loop line plays through parts marked to delete; two projects can share a name; Settings from the editor goes Back to Projects; dragging a range doesn't scroll the timeline; In/Out typed past each other snap silently; picking a "Nobody" line keeps the previous character for Add; Ctrl+Z in a text field moves focus out; the Lines count ignores the search; "Unassigned" on the timeline vs "Nobody" in the list; Delete on a picked block does nothing; Ctrl+click doesn't tick timeline blocks; Discard can be undone; colours can repeat; dragging a block doesn't pick it.
