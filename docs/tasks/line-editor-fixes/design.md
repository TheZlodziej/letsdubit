# DUB-126: ten problems of the line editor

Findings 86, 89, 91, 92, 93, 95, 160, 164, 165 and 168 of the tests of 24 December. Jakub, 24 Dec: "other than adding buttons or random text seems fine"; 25 Dec: "yes do all 10". So nothing here adds a button or a text.

| Finding | Before | Now |
| --- | --- | --- |
| 160 | Remove line in the timeline's menu removed the ticked lines, not the one clicked | It removes the one clicked. On one of several ticked lines the item is Remove selected, as in the list, and asks |
| 86 | Character under the video changed only the selected line, ticked or not | With two or more lines ticked it shows and changes theirs. It's empty when they have different characters |
| 168 | Ctrl+S left out a time or a character's name still being typed | It's taken first, and the cursor goes back to the field |
| 89 | After Add line, typing ran shortcuts | The cursor is in Text, also after Add line here and a double-click on the timeline |
| 164 | A line with a deleted part inside it was saved longer than the question said: what was left after the part was joined to it | It ends at the deleted part, as the question says (and DUB-17's design). When under 0.2 s is left before the part, the line keeps what's after it; the question now says that too |
| 165 | After a deleted part was saved, the video was at 0:00 and the playhead where it had been | The playhead stays at the same moment of the video, and the video goes there |
| 95 | The voice wave on the timeline kept a character's old colour | It's drawn again |
| 91 | "Merged 3 lines into line 6" when it was line 4 | The number is the one the line has after the merge |
| 92 | In and Out were cut off at 1280×800 | The form always has the height of its fields (242 px), and the video gives way. In a window too low for both, the video with its bar keeps 120 px and the form scrolls |
| 93 | In a small window Text had no room at all | The other columns get narrower with the panel. Under 380 px In goes: the selected line's form shows it. Text keeps about 15 letters at 960 px, the smallest window |

The video pane's 480 px minimum (16 Dec) stays, so in the smallest window the lines have 263 px.
