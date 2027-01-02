# DUB-214: 39 bugs of the line editor

Batch 2 of the bug hunt of 1 January 2027 (B9 to B48), accepted by Jakub on 2 January. B35 is left out: ticked lines merge without a question on purpose (DUB-165). Nothing here adds a button, a text or a question.

| Bug | Now |
| --- | --- |
| B9 | Character changes the ticked lines only when the line shown is one of them (it changed them always, DUB-126); otherwise the line shown |
| B10 | After Delete the next line the search shows is picked. A picked line the search hides can't be removed, cut or merged |
| B11 | After a click on a tick box, Snap, Follow playhead, Zoom or Volume the editor's keys work. Reached with Tab, those keep Space and the arrows |
| B12 | Delete is about a character after a click on its name, its colour or its tick box, Add character, a merge or its menu |
| B13 | The open Character list takes the keys, as a menu does |
| B14 | Ctrl+Z keeps the cursor in the field, also when it goes back to another line |
| B15 | Ctrl+wheel keeps the spot under the mouse, the slider the middle of the view. Zooming no longer goes to the playhead |
| B16, B17 | A time or name being typed counts as unsaved: Save is on, and leaving or closing asks. What isn't a time doesn't count |
| B18 | A save leaves the text as typed, and keeps what was changed while it saved. Spaces around a text aren't a change, as saving takes them off |
| B19 | A moved line snaps with whichever end is nearer to something |
| B20 | On another track a line's time changes only after 8 px sideways |
| B21 | The track under the mouse, counted with the tracks' real height (34 px, it was 32) |
| B22 | A drag picks the line; the playhead stays |
| B23 | A picked part changes the ticks once it's 0.2 s long |
| B24 | Merge takes the next row: the next line the search shows |
| B25 | A new, pasted or split line, or one that Undo changed, ends a search that hides it |
| B26 | The search matches the word Unassigned (in the app's language) |
| B27 | Add uses the picked line's character, or the character picked after it |
| B28 | Remove and Merge are about the one ticked character |
| B29 | The list's menu offers Remove line on a line that isn't ticked. Merge selected stays there (17 Dec) |
| B30 | Rows can't be highlighted as text |
| B31 | With Follow playhead off the timeline scrolls only when the playhead is put somewhere, not when the video loops, skips or pauses |
| B32 | The timeline can take all the video (120 px at least) and the line's form (242 px) leave. Never under 30% of the window, as before |
| B33 | One `:has()` rule was checked on every element; rows out of view aren't laid out, and only changed rows are drawn again; the timeline draws what's near the view |
| B34 | A cut saves the lines and the project first and swaps the video last. If any of it fails, the old ones are put back |
| B36 | A change that changes nothing is no step. Undo goes past steps that end where they began |
| B37 | Undo and redo pick the line they changed. The video goes there unless it's on that line. Not when characters came or went |
| B38 | After Delete the video goes to the newly picked line. After Ctrl+X it stays, so Ctrl+V puts the line back where it was |
| B39 | Remove and Merge work with one ticked line |
| B40 | Esc puts the old time back; the arrows count from the typed one |
| B41 | The message scrolls into view |
| B42 | Ctrl+click and Shift+click on a name tick it |
| B43 | Ctrl+click adds the picked line only when it's shown |
| B44 | Play line reads the line's End while it plays |
| B45 | The timeline doesn't scroll while a part is picked |
| B46, B47 | No zoom and no menu during a drag |
| B48 | The bars count from the size on screen |

B33, 1,500 lines in two hours, in Chromium with the development build: a key in Text took about 150 ms, now about 25 ms.

Tests: `tests/ui/lines-editor-bugs.test.tsx`, and `tests/contract/core_project.rs` for B34.
