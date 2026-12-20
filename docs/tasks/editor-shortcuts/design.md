# DUB-53: Keyboard shortcuts in the line editor

Jakub, 20 Dec 14:00: "in lines editor, allow delete button for deleting stuff. It would be nice if we had all sort of standard options like delete, ctrl+c ctrl+v, ctrl+x, etc. (use system's standard so e.g. on macos it would be cmd+c to copy)." 14:01: "hold control to select multiple lines at the same too." The list below was agreed in the thread at 14:03.

Mod is ⌘ on macOS and Ctrl elsewhere. None of these act while typing in a field (the field keeps its own editing), while a dialog or menu is open, or while the new video is being made.

| Keys | Does | Asks first |
| --- | --- | --- |
| Delete, Backspace | Removes the selected line. With 2+ lines ticked: the Remove N lines question. When a character row was clicked last: removes the character | 2+ lines; a character that still has lines |
| Mod+C | Copies the selected line, or the ticked lines: character name, text, times. Also plain text to the system clipboard | No |
| Mod+X | Copies, then removes them | No (Mod+Z) |
| Mod+V | Pastes the copied lines at the playhead, gaps kept, inside the video. Characters by name, else Unassigned. Works in another project | No |
| Mod+A | Ticks every line the search shows | No |
| Esc | Unticks every line and character | No |
| Mod+S | Save | Only with parts marked to cut (the existing question) |
| Mod+click, Shift+click on the timeline | Ticks lines like the list does | No |

- Undo and redo keep Mod+Z, Mod+Y and Mod+Shift+Z; the Undone message names the platform's redo (Ctrl+Y, ⌘⇧Z).
- Button titles show their key in the platform's style: Remove line (Delete), Save (⌘S / Ctrl+S).
- Delete on a part picked on the timeline still marks it to cut (the timeline uses the key first).
- Space, I, O, ↑ and ↓ stay as they are.

Mod+S is the one key that also works while typing in a field, so a change being typed can be saved.

Tests: `tests/ui/editor-shortcuts.test.tsx`.

Gameplay test (on Windows and on macOS): open a project in the editor. Click a line, press Delete: it goes. Tick three, press Delete: it asks. Tick two, Mod+X, move the playhead, Mod+V: they come back there with their characters. Mod+C on one, open another project, Mod+V. Mod+A, Esc. Click a character with lines, Delete: it asks. Change a line, Mod+S: Saved. Mod+click two blocks on the timeline: both ticked in the list.
