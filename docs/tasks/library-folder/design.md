# DUB-59: Choose where the Library is stored

Jakub, 20 Dec 19:13: "I want to be able to select library storage too". 19:14, on the card "When you change the Library folder, what should happen to videos already dubbed?": "Offer to move them".

The Library folder is where Export puts dubbed videos: the export folder the app already remembers (`export-folder.txt`, else Videos/Let's dub it!). Until now it could only be changed from Export.

Settings, Storage, under Projects folder:

| Field | Shows | Change |
| --- | --- | --- |
| Library folder | The Library folder | Opens the folder picker there (DUB-58), titled "Library folder". With dubbed videos in the Library it asks "Move your dubbed videos too?" (`1 dubbed video is in <folder>.`), Leave them / Move videos, as Projects folder does |

- Leave them: Export uses the new folder from now on; the Library still lists the old videos where they are.
- Move videos: each dubbed video's folder moves into the new one (a rename on the same drive, a copy then delete on another, the same code as moving projects), the Library's list points at the new places, and Export uses the new folder. "Moving videos" shows the percent. Then "Videos moved", or in red "Videos moved, but some old files are still in <old folder>" / "Couldn't move the videos: <why>" with nothing changed.
- A dubbed video already in the new folder stays. A folder there with the same name as one being moved stops the move before anything moves.
- Export, Change still picks a folder for that export and remembers it, so Settings shows it next time.
- Only on desktop (the web app has no Library folder).
- The setup wizard's Storage step has it too, under Projects folder, with the same Change and the same questions (Jakub, 21 Dec: "missing library folder in wizard"). Settings and the wizard show the same Storage fields from one component, so a folder added to one is in both.

## Values copy on click

Jakub, 20 Dec 19:27: "if there is anything you'd want to copy in the settings (uuid, folders, etc.) make them copy on click (add notification in status bar)".

Computer ID, Projects folder and Library folder are text that copies itself on click (the copy pointer, underlined on hover, named "Copy <field>"). The status bar says "<field> copied"; if the system won't copy, in red: "Couldn't copy. Select it and copy it yourself." (the Party panel's words). Fields you type in (Name, servers) are left as they are: they copy the usual way.

Ports: `VideosPort.folder()`, `setFolder(path)`, `moveFolder(path, progress)`, the same shape as `ProjectsPort`'s. Desktop commands `library_folder`, `library_set_folder`, `library_move_folder`. Moving takes any list of folders: `move_folders` in the project-folder adapter, which `move_projects` now uses too.

Tests: `tests/ui/library-folder.test.tsx`, `tests/ui/setup-wizard.test.tsx` (AC8, AC9: the Storage step); Rust inline in `moving.rs` (any folders) and `export.rs` (the list follows a move).

Gameplay test (desktop): export a project so the Library has one video. Settings, Library folder, Change: the picker opens at the Library folder. Pick another folder, Move videos: the progress shows, then Videos moved; the Library still plays and shows the video, now from the new folder, and Export's folder is the new one. Change again, Leave them: the old video stays listed.

Gameplay test (desktop, wizard): Settings, Run setup again, Next to Storage: Projects folder and Library folder are both there with their current folders. Change the Library folder, Finish: Settings and Export show the new one.
