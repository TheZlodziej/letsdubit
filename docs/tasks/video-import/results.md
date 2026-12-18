# Results: Import a video and make the playback proxy

Checked in a desktop build of this branch (own profile folder through
`LETSDUBIT_DATA_DIR`), FFmpeg 7.1 from PATH, a 90-second 1080p test video.

| AC | Result |
| --- | --- |
| AC1 | Pass. New project opens the system picker ("Pick a video", cancelling adds nothing). The row appeared at once with "Making playback copy" and the percentage (screens/projects-copying-dark.png) |
| AC2 | Pass. Finished in about 10 s: 1:30, Just now, Edit and Host party. The folder holds `original.mkv`, `proxy.mp4` (h264 720p + aac, 90.03 s) and `letsdubit.json` (screens/projects-ready-*.png) |
| AC3 | Pass. After a restart both rows are listed, newest first |
| AC4 | Pass. A text file named .mp4 says "Can't read this video"; Remove asks first and deletes its folder (screens/projects-remove-dark.png) |
| AC5 | Pass in component tests (FFmpeg is installed on this PC) |
| AC6 | Pass in core and component tests |
| AC7 | Pass. Settings, Storage shows the folder with Change (screens/settings-storage-dark.png) |
| AC8 | Matches the canvas H1 Projects list: thumbnail block, name, Characters and Lines (empty until DUB-7), Length, Edited, Edit and Host party. The canvas's "Host a party" button in the toolbar is left out, as Host a party is a sidebar tab since DUB-15 |
| AC9 | tests/architecture passes |

Deviations:
- The percentage sits next to the progress bar and "Making playback copy" under the name, so the row needs no wide label.
- Edit is shown but off until the line editor exists. Host party starts a party without the project for now (DUB-9 adds it).
- "Long videos take a while" is not shown: the length is only known once the copy starts.

## Retest in the build `pnpm dev:desktop` runs (2026-12-14)

Jakub asked for a thorough test, one feature at a time. Run in `target/debug/letsdubit-desktop.exe` (the exe `pnpm dev:desktop` starts) with its own profile folder, driving the real Windows pickers. Videos: a 10-minute 1080p H.264 mp4 (1.1 GB), a silent MPEG-4 avi, a vertical VP9/Opus webm, a text file named .mp4 and a cut-off mp4.

| Feature | Result |
| --- | --- |
| New project, picker | Pass after fix 1. Cancel adds nothing |
| Progress | Pass. Row at once, percent rising 1, 3, 5… while Settings and other tabs stay usable (screens/retest-copying.png) |
| Finished rows | Pass. 10:00, 0:20 (no sound track) and 0:15 (vertical, proxy 406x720), all with Edit and Host party. Order fixed (fix 2) (screens/retest-ready-*.png) |
| Bad files | Pass. Text file and cut-off mp4 both say "Can't read this video" with Remove (screens/retest-problems-light.png) |
| Remove | Pass. Asks first, Cancel keeps the row, Remove project deletes the folder |
| Closing mid-copy | Pass after fix 3. Restart shows "Playback copy unfinished" with Try again (screens/retest-unfinished-dark.png) |
| Try again | Pass after fix 4. Shows progress, then the ready row |
| Restart | Pass. Every project comes back |
| Storage, Change | Pass. Cancel keeps the folder; a new folder lists empty and new projects go there (screens/retest-storage-dark.png). Projects in the old folder stay there (moving them is a non-goal) |
| Host party | Pass after fix 5. The lobby shows the project (screens/retest-lobby-project-*.png) |

Fixes, each with a regression test that fails without it:
1. New project opened another system picker on every click (the picker isn't modal; seven stacked up). Now one at a time, and the button is off while it's open. `tests/ui/projects.test.tsx` "one picker at a time".
2. A copy that finished stayed where it was in the list, so the order changed after a restart. Rows now always sort newest edited first. "keeps newest-edited first".
3. Closing the app left FFmpeg running on its own, still writing the playback copy. The app now ends everything it started when it closes (a Windows job). `client/adapters/ffmpeg` "programs_started_by_the_app_end_when_it_closes".
4. Try again kept showing "Playback copy unfinished" while the copy ran, and a second press started a second FFmpeg on the same file. Moved into core as `retry_import`, which marks the row copying and refuses while a copy runs. `tests/contract/core_project.rs` "trying_again_shows_copying_and_runs_one_copy_at_a_time".
5. After Host party on a project, the lobby said "No projects yet" and "No project picked". The lobby now lists ready projects with the hosted one picked. "Host party on a project opens the lobby with that project picked".

Not changed: characters and lines stay empty until DUB-7, and Start recording stays off.

## Jakub's feedback on the Projects tab (2026-12-14)

| Feedback | Change | Regression test |
| --- | --- | --- |
| Edit button is still not working | Edit (or double-click a row) opens the project in the editor (canvas: Line editor). The video plays from the playback copy, the title bar shows the name, and Projects in the footer goes back. Characters and lines stay empty until DUB-7 (screens/feedback-editor-*.png) | "Edit button is still not working" |
| I'm not able to edit project's name | Name field in the editor with Discard and Save, asking before you leave it unsaved; Rename in the row menu; a name at New project. Core `check_project_name` (1 to 80 characters, one line) and `rename_project` | "I'm not able to edit project's name", "Rename from the row menu", core_project "a_project_can_be_named_at_import_and_renamed_later", "project_names_are_one_line_of_80_characters_at_most" |
| Context menu for every project | Right-click a row, or its More (⋯) button: Edit, Host party, Rename, Reveal in File Explorer, Delete (Try again on a cut-off copy). Arrow keys move, Escape closes (screens/feedback-menu-dark.png) | "context menu for every project" |
| Delete button is missing | A Delete (bin) button on every row, asking first; off while a copy is being made (screens/feedback-delete-dark.png) | "Delete button is missing" |
| Host party icon | People instead of the microphone | "I dont like the Host party button icon" |
| New project forces you to import a file | New project opens a dialog that says what a project is, with Choose video and a Name you can change; nothing is made until Create project (screens/feedback-new-*.png) | "New project immediately forces you to import file" |

Also: Reveal in File Explorer gives explorer backslashes; a folder written as "C:/…/projects" opened Documents instead (project-folder "reveal_gives_explorer_backslashes").

Checked in a copy of the app built from this branch with its own profile: every row above, plus the video playing in the editor (20 s, 640 px) and Reveal opening the projects folder.

## Round 2 (2026-12-14, evening)

| Feedback | Change | Regression test |
| --- | --- | --- |
| Remove labels from the buttons | Row buttons are icons (Edit, Try again, Delete, More) with a tooltip and an accessible name (screens/r2-rows-dark.png) | "Remove labels from the buttons" |
| Remove host party button, keep it under right click | Host party is only in the row menu | same test |
| Host party icon on the left | Sidebar Host a party shows people | "Change host party icon on the left" |
| Reveal in file explorer should not exist in lines editor | Removed from the editor; still in the row menu | "Reveal in file explorer should not exist in lines editor" |
| New project redesign | No description. Name first (focused), then Video: a drop zone for a file dragged from File Explorer, with Choose video. An empty name takes the video's. Files that aren't videos are refused (screens/r2-new-*.png) | "no description, Name before Video…", "a video dragged in from File Explorer…", drop zone stylesheet rule |

Checked in a copy of the app: labels, sidebar icon, focus, the drop zone lighting up and taking a dropped .webm (Tauri drag-drop events sent to the page), the project named after the video, and the editor without Reveal.

Line detection, adding characters and lines yourself, and the timeline are DUB-7 and DUB-8.
