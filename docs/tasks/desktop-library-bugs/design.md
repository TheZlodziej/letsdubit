# DUB-217: desktop app and Library bugs

Batch 5 of the bug hunt of 1 January. Jakub, 1 Jan: "All obvious bugs can be listed at once and ill accept them in batches". Built on DUB-213. The only thing that looks different is the Restore icon of a maximised window (B105).

## What changes

- **B83** Setup doesn't let a new user skip their name.
- **B84** Changing the language and saving while leaving Settings keeps the new language.
- **B85** Tab stays inside an open dialog.
- **B86** Run setup again asks about unsaved Settings.
- **B87** The Projects folder can't be changed while a project is being made.
- **B88** Result remembers what you ticked under Include, and the export folder.
- **B89** A microphone test that reaches 10 seconds always keeps Play.
- **B90** The lowest project's menu doesn't open with Delete under the mouse.
- **B91** After a dialog closes, the keyboard stays where you were.
- **B92** Projects keeps the search and scroll position.
- **B93** A new name in Settings also changes in an open lobby.
- **B94** Edit disappears from notifications about deleted projects.
- **B95** New project keeps what you entered after Escape.
- **B96** Closing a game without takes doesn't warn about takes.
- **B97** "Saved to …" isn't cut off by an older warning.
- **B98** Escape closes a dropdown whose options are all off.
- **B99** Three buttons keep the keyboard focus, and Tab closes an open menu.
- **B100** Setup focuses the first field, and arrows change choices.
- **B101** Ctrl+A doesn't mark the whole app.
- **B102** Dragging the app's own pictures doesn't show "Drop a video".
- **B103** Long names wrap in the bell's list.
- **B104** Two small drawing slips are fixed.
- **B105** The maximise button changes to Restore.
- **B106** FFmpeg stops when the app closes.
- **B107** Linux: Export project asks before it replaces a file.
- **B108** Linux: Ctrl+Z undoes typing in fields.
- **B109** Linux: a middle click on the sidebar doesn't break Back.
- **B110** About scrolls with the keyboard.
- **B111** A finished export shows up in an open Library.
- **B112** Export again keeps the name you gave the video.
- **B113** An open game follows the Library folder when you move videos.
- **B114** Move videos works when two folders have the same name.
- **B115** Delete doesn't leave half a video behind when a file is in use.
- **B116** Old errors go away when you do something new.
- **B117** Search works without Polish letters and in any word order.
- **B118** Library keeps the search and scroll position.
- **B119** The player's keys work after a click on its title.
- **B120** Play in a notification loads the newest version.
- **B121** The player's bar isn't cut off.
- **B122** Previous and Next keep working when the video leaves the list.
- **B123** Resizing the Name column doesn't select text.
- **B124** The search empties when the list is empty.
- **B125** Long names are shortened properly in the player's title.
- **B126** The size beside Voice lines counts the original voices too.

## How

- **Dialogs** (B85, B91, B98): `useModal` keeps Tab inside the top dialog and gives the focus back to what opened it, also through a menu that is gone. `useEscape` is a stack: one press closes the top one only.
- **Choices** (B100): `arrowsPick` and `radio` in `radios.ts`, for every radio group.
- **Buttons that turn off after their work** (B99): `HeldButton` keeps the focus until it moves on.
- **Lists** (B92, B118, B124): `useKept` keeps the search and the scroll position until the app closes.
- **Search** (B117): `found` in `search.ts`, without accents and with the words in any order. Used by Library, Projects, the dropdowns, Settings and the server's log.
- **Takes** (B96): the app counts a game as having takes once one was recorded or kept.
- **FFmpeg** (B106): the adapter knows its running children and stops them when the app closes.
- **Folders** (B113 to B115): a move says where each video went; two folders with one name both move; Delete renames a folder aside before it empties it.

## Tests

`tests/ui/desktop-bugs.test.tsx`, `tests/ui/library-bugs.test.tsx`, and inline in the desktop app and the ffmpeg adapter.

## Gameplay test

In the pull request. It covers what only the real app has: Windows, file pickers, the window's own buttons and a real game.
