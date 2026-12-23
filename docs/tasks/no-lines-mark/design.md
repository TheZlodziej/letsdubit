# DUB-103: Mark characters with no lines

Jakub, 23 Dec: "lines editor - mark people with no lines in the list (should be removed)".

## What happens

- In the line editor's Characters table, a character with no lines says "No lines" at the right of its row, in the warning colour.
- The mark follows the draft, before Save: it goes when the character gets a line, and comes when their last line is removed or given to someone else. Ctrl+Z too.
- Resting the pointer on it says "Remove the character if it isn't needed".
- Nothing is removed by itself. Remove and Delete already take a character without lines straight away, and several can be ticked and removed together.
- A long name is cut short before the mark is.

## Where

`features/projects/EditorScreen.tsx`, the Characters table. Its style is `.ed-none` in `app.css`.
