# DUB-58: Folder pickers open at the folder in use

Jakub, 20 Dec 19:09: "make file explorers (e.g. from selecting projects directory) start in currently selectex directory".

The app has two folder pickers. Each now opens at the folder its field shows, and each says what it picks:

| Where | Opens at | Title |
| --- | --- | --- |
| Settings, Projects folder, Change | The projects folder | Projects folder |
| Export, Export folder, Change | The export folder on screen (the remembered one, or the one just picked) | Export folder |

- `PickerPort.folder(title, start)`: the system folder picker, titled `title`, opened at `start` (Tauri dialog `defaultPath`). An empty `start` lets the system choose, as before.
- If the folder no longer exists the system picker opens where it would have before; nothing is shown.
- Export's picker was titled "Projects folder" by mistake; it now says "Export folder", the name its field already has.
- File pickers (Pick a video, Import project, Add a Whisper model) have no folder in use, so the system keeps opening them where the person was last.

Tests: `tests/ui/pickers-start-here.test.tsx`.

Gameplay test (desktop): Settings, Change the projects folder: the picker opens in the projects folder. Cancel. Open Export, Change: it opens in the export folder. Pick another, Change again: it opens in that one.
