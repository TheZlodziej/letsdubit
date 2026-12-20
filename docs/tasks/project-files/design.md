# DUB-52: Project files (.dubit)

Jakub, 20 Dec 13:02: "allow for exporting/importing projects - they should export as a zip with custom extension like .dubit. If that's possible associate an icon to those - dubit icon with a cog/arrow/file to indicate that it's project file"

- A project file is a zip named `<project name>.dubit` holding the project's folder: `letsdubit.json`, the original video, the playback copy, `script.json`, `takes.json` and `takes/*.wav`. Files the app makes again when needed (picture, waveform) and half-written ones (`*.tmp`, `download.mp4`) stay out.
- Entries are stored, not compressed (videos don't shrink), and written straight to disk one file at a time, so a long video never sits in memory. A zip holds files under 4 GB each; a bigger one says so.
- Projects: each ready project's ⋯ menu and right-click have **Export project**. A save dialog asks where, with `<name>.dubit` filled in. The status bar says "Exporting <name>…", then "Saved to <path>" (the path opens its folder).
- Projects toolbar: **Import project**, beside New project. It opens a file dialog for `.dubit` files. The status bar says "Importing <file>…", then the project is in the list with its name, lines, takes and cut, and "Imported <name>".
- An imported project is always a new project with its own id, so the same file imported twice gives two projects, and importing on the computer it came from never overwrites the original. Its Edited time is the import.
- Jakub, 20 Dec 13:51: "Export the project with some sort of guid to prompt user that the project is already there and. Ask him if he wants to import it again if it is there". The project's id is its guid: `letsdubit.json` goes first in the file, and an imported project keeps the id it came from as `origin` (a copy exported again still names the first project). Import reads `letsdubit.json` alone, and when that project, or an earlier import of it, is in Projects, it asks "<name> is already in Projects": **Import again** adds another copy, **Cancel** imports nothing.
- A file that isn't a project file (no `letsdubit.json`, a damaged zip, or names that would leave the project's folder) is refused with "That isn't a Let’s dub it! project file", and nothing is left behind.
- While a project is unpacked its folder starts with a dot, and the Projects list skips such folders, so a half-imported project never shows.
- Opening a `.dubit` file from the file manager starts the app (or, on macOS, the running app) and imports it on Projects.
- File association: the installers register `.dubit` as "Let’s dub it! project". The file icon is the app icon on a page with a folded corner and a small cog, so it reads as a file of the app, not the app. Windows (NSIS) sets it as the file type's icon; macOS gets it through Info.plist; the Linux .deb installs a MIME type (`application/x-letsdubit-project`) with the icon. The AppImage can't register file types.

Tests: `client/core/src/zip.rs` (streaming writer and reader, unsafe names), `tests/contract/core_project_file.rs` (export and import rules), `client/adapters/project-folder` (pack and unpack on disk, dot folders skipped), `tests/ui/project-files.test.tsx` (menu item, toolbar button, statuses, opened files), `tests/deploy/project-files.test.ts` (file association and icon in every installer).

Gameplay test: Export a project with takes, delete it, double-click the .dubit file: the app opens on Projects with the project back, its lines and takes in place. Import the same file again: a second copy. The .dubit file shows the project-file icon in File Explorer.
