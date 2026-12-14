# Core: Line editor

Core sentence: In a project's editor the host adds and edits characters and timed lines by hand, sees them on a timeline over the video, and saves them with the project.

## Acceptance criteria

AC1 Given the editor, when the host presses Add under Characters, then "Character 1" appears with the first palette colour, ready to rename; renaming and changing colour show at once in the lists and the timeline.
AC2 Given a character with lines, when it is removed, then the editor asks first and its lines become unassigned.
AC3 Given the video at 0:12.4, when the host presses Add under Lines, then a line 0:12.4–0:14.4 for the selected character is added and selected.
AC4 Given a selected line, then the host can change its character, text, In and Out (typed, set to playhead, nudged), and In ≥ Out or a line past the video's end is refused with a message.
AC5 Given lines, then the timeline shows one track per character (and Unassigned) with a block per line; clicking seeks or selects; dragging a block or its edges changes In and Out.
AC6 Given unsaved edits, then the footer says "Not saved" with Discard and Save, and leaving asks first; after Save, closing and reopening the project shows the same script.
AC7 Given Projects, then each row shows its Characters and Lines counts.
AC8 client/core stays std-only; the script file sits behind `ProjectStore`.

## Modules touched (rough)

client/core (script.rs, ports), client/adapters/project-folder, client/desktop, client/ui (features/editor, projects, ports, adapters/tauri).
