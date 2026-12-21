# DUB-66: A player's downloads go into Library and Projects, and a dialog says so

Jakub, 21 Dec 19:07: "When you download video in app there needs to be a notification. It should also unzip it in the user's library folder. Same with savign a project when host allows it - no notification at all (should be popup window that tells you that you saved it for both and that it's available in corresponding tabs)."

- **Download** of the dubbed video on Result (desktop app): the host's zip is unzipped into the Library folder (Settings, Storage, DUB-59), in a folder named as the zip (`Space Pirates 2026-12-17 15-07`, or `... (2)` if that's taken), and listed in Library like the player's own exports: its project name and export time come from the export's `letsdubit.json`, its voices from the `voices/` folders, its length and picture from the dubbed video. The zip itself is no longer copied.
- **Download** of the party's project (DUB-55, desktop app): the project file is imported into Projects, as Import project does. If it's in Projects already (the same project, imported before), nothing is added.
- Either way a dialog opens: **Saved to Library** / **Saved to Projects**, "You'll find Space Pirates in Library." (or Projects), with **OK**; Escape closes it too. A project that was there already: **Already in Projects**, "Space Pirates is already in Projects." The status bar still says "Saved to <path>", and the path still opens its folder.
- A browser player still downloads the zip and the project file; the browser's own downloads say so, so there's no dialog.

Port: `saveResult` and `saveProject` answer with `Saved { path, name, tab?, already? }`; `tab` is set only by the desktop app.

Tests: `tests/ui/saved-to-tabs.test.tsx`; Rust in `export.rs` (unzipped and listed, a broken zip leaves nothing) and `project_files.rs` (into Projects once).

Gameplay test: host and a desktop player play a game; the host exports and ticks Players can save the project. On the player's Result, Download the zip: a Saved to Library dialog; Library lists the video with its picture and plays it; its folder is in the Library folder, unzipped. Download the project: Saved to Projects; Projects lists it and it opens with its lines and takes. Download it again: Already in Projects. A browser player's Download still downloads, with no dialog.
