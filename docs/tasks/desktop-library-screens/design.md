# DUB-222: desktop app and Library screens

The screen changes of the bug hunt of 1 January that Jakub accepted on 2 January for the desktop app and Library. Three other tasks build the rest (joining, parties, phones and browsers). Built on DUB-218.

Not built, as Jakub rejected them: U58, U65, U70, U73, U74. U71 was dropped.

## What changes

- **U55** A disk that fills up while a project is made leaves it Unfinished with "Your disk is full.", and the arrow tries again.
- **U56** "Move your projects too?" says what leaving them does.
- **U57** The lobby's Project list has a search box.
- **U59** Projects leaves out Characters and Lines in the smallest window. A cut status is whole on hover.
- **U60** Why an import or export of a project file failed stays until it's closed. A long file name is cut before its extension.
- **U61** In Settings a folder's path is on its own line in the smallest window, and cut in the middle.
- **U62** On another page, a notification says how an import or export of a project file ended.
- **U63** An export to a disk without room is refused before it starts, and says so when the disk fills up during it.
- **U64** Update is off during a recording and says why. Its window doesn't open by itself over Result.
- **U66** A Projects or Library folder the app can't write in, or one of the system's own, is refused, and the old one stays. The Projects folder can't be changed while a project is being edited, which Projects ends (Jakub, 2 Jan).
- **U67** Column titles stay at the top of Projects and Library.
- **U68** Setup's last step has Download models in the bar. Finish is the main button once they're here.
- **U69** Play's three cards fit side by side in the smallest window. People is right under the code in every lobby.
- **U72** A project without characters says "No characters".
- **U75** A missing FFmpeg isn't blamed on the video.
- **U76** The microphone test warns when no sound came in.
- **U77** Library says when its folder is missing, with a button to Settings.
- **U78** A video whose folder moved stays in the list as "Moved or deleted".
- **U79** Move videos moves only those in the Library folder, and says how many stay.
- **U80** Result says when an export can't be added to Library.
- **U81** Play in a notification says when the video is gone.
- **U82** Notifications show under an open video's title.
- **U83** Deleting a video says when it worked.
- **U84** A list made by a newer version is said. Files that are deleted count as deleted when the list can't be saved, and a rebuilt list has the real lengths.
- The menu in Projects and Library names the computer's own file manager: File Explorer, Finder, or file manager on Linux (the test on a Mac, 2 Jan).
- Every shortcut the app shows comes from `keys.ts`, as in Settings, About: ⌘ and Return on a Mac, Ctrl and Enter elsewhere (Jakub, 2 Jan). On a Mac ⌘V in New project reads the clipboard itself.

## How

- **Disk** (U55, U63): the FFmpeg adapter tells a full disk from other failures by what FFmpeg says. The core keeps such a project Unfinished. An export adds up the sizes of the ticked parts and asks the disk before it starts.
- **Folders** (U66, U77): a folder is tried by writing a small file in it. The list of videos is refused with a code (`no_library`, `newer`) in place of an empty list.
- **Videos** (U78, U79, U84): each row says whether it's missing and whether it's in the Library folder. Sizes and lengths are kept in the list, so they show without the folder.
- **Small window** (U59, U61): container queries, so the sidebar counts too. `cutPath` measures the room and keeps whole folder names.
- **Notifications** (U62, U64): `Notes.change` changes one in place, and a button can be off.
- **Microphone** (U76): a clip says whether it's `silent`, by the same limit as a take.

## Tests

`tests/ui/desktop-screens.test.tsx`, `tests/ui/library-screens.test.tsx`, `tests/contract/core_project.rs`, and inline in the desktop app and the FFmpeg adapter.

## Gameplay test

In the pull request. It covers what only the real app has: a full disk, a disconnected disk, a protected folder and a real update.
