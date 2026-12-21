# DUB-68: Stop a copy while it runs

Jakub, 21 Dec 19:48: "allow stopping when copying files".

Two places copy files with a progress bar and couldn't be stopped. Both get the Stop that downloads and line finding already have: it says Stopping… at once, until the work has ended.

## Projects: "Copying files…"

- The row's Stop button and the menu's Stop are there while files are copied too. Before, an empty space kept the button's place.
- Stop ends the copy of the video into the project's folder, or the making of the playback copy, whichever runs. The half-written file is deleted.
- The project ends up Unfinished and says "Stopped", as after stopping a download: Try again or Delete. Try again doesn't start over what is already there: a downloaded video, or the whole copied video.
- The row also says "Copying files…" while a saved cut is made. Stopping that keeps the old video and lines; the row is ready again and says "Stopped".

## Settings: Moving projects, Moving videos

- The dialog gets a Stop button. It only matters when moving to another drive: on the same drive the move is a rename and ends at once.
- Stopping deletes what was copied so far. The originals were never touched, the old folder stays the one in use, and the status bar says "Stopped. Your projects are still in <old folder>" ("Your dubbed videos are…").
- At 100% everything is copied and Stop is off: the old files are being deleted.

## How

- Core: `finish_import`, `recut` and `Media::make_proxy` take the `Progress` that downloads use (returning false stops, `Interrupted`). `ProjectStore::copy_in` asks `go_on` between chunks.
- `move_projects` and `move_folders` ask `go_on` between chunks, not only when the percent changes: 1% of a big folder can take many seconds.
- UI: `moveFolder(path, progress, stop)` takes an `AbortSignal`; the Tauri adapter turns it into the `move_stop` command.

Not included: exporting a dubbed video, and exporting or importing a project file. They don't say "Copying files…".

Tests: `tests/ui/stop-copying.test.tsx`, `tests/contract/core_project.rs`, and inline in the project-folder and ffmpeg adapters.

Gameplay test (desktop):
1. New project with a long video file. While it says "Copying files…", press Stop: it says Stopping…, then Stopped. Try again finishes it.
2. Settings, Projects folder, Change to a folder on another drive, Move projects, Stop: the projects are still in the old folder, and the new one has nothing left in it.
3. The same with the Library folder.
