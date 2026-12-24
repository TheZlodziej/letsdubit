# DUB-103: Mark characters with no lines

Jakub, 23 Dec: "lines editor - mark people with no lines in the list (should be removed)".

## What happens

- In the line editor's Characters table, a character with no lines has a "No lines" pill at the right of its row, in the warning colours. It has the shape of the Current pill in the Takes menu (Jakub, 24 Dec: "should probably be displayed in a pill? Check with other notifications like that").
- The mark follows the draft, before Save: it goes when the character gets a line, and comes when their last line is removed or given to someone else. Ctrl+Z too.
- Resting the pointer on it says "Remove the character if it isn't needed".
- Nothing is removed by itself. Remove and Delete already take a character without lines straight away, and several can be ticked and removed together.
- A long name is cut short before the mark is.

## Where

`features/projects/EditorScreen.tsx`, the Characters table. The pill is `.pill` in `app.css`, shared with the Takes menu; `data-warn` gives it the warning colours.
