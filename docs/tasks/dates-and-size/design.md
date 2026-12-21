# DUB-51: One date format, and a Size column in both libraries

Jakub, 20 Dec: "dates in project and dubbed videos tabs need to match (in format)" and "we should add size used (disk space) column in both projects and dubbed videos tables".

## Dates

Projects showed when a project was edited as "Just now", "5 min ago", "Today", "Yesterday", "Dec 2". Dubbed videos showed when it was saved as "17 Dec 2026, 15:07", the format Jakub asked for on 17 Dec 15:17 ("creation (save) date", not "Just now").

Both now use the Dubbed videos format, day month year, 24 h time: `17 Dec 2026, 15:07`. The headers keep their words (Edited, Saved): they are different things. Both date columns are 128 px so the date fits. To keep Projects inside the 960 px window with the sidebar open, its fixed columns are as narrow as what they hold (Characters 80, Lines 48, Length 64, Size 72, Edited 128, buttons 102 px); before this the ⋯ button was already cut off there.

## Size

A Size column after Length in both tables: the disk space the thing takes, in the units File Explorer uses (1 KB = 1024 bytes): `0 B`, `512 B`, `12 KB`, `3.4 MB`, `340 MB`, `1.2 GB`. One decimal under 10, none from 10 up. It's a number, so it sits right. Empty when not known (a row that is still being imported).

- A project: everything in its folder (the copy of the video, the playback copy, the takes, the script).
- A dubbed video: everything in its export folder.

Folders are walked with the standard library; links aren't followed. The sizes are read each time the list is read, so they're never stale. The list of dubbed videos in `videos.json` doesn't store them.

## Ports

`Project.sizeBytes` and `DubbedVideo.sizeBytes`: `number | null`, optional so older fakes and events still fit.

## Library

Jakub, 20 Dec 13:49: "rename "Dubbed videos" to "Library"". The sidebar item, the page heading, its table and its search box say Library. The empty list still says "No dubbed videos yet": that's what the list holds.

## Play test 20 Dec 13:52-13:54

- The Projects table scrolled sideways in the smallest window: fixed by the narrower columns above; a test checks the narrowest columns fit even with a widened Name column.
- Hovering a name (and Library's cast) shows all of it.
- Opening a folder is "Reveal in File Explorer" in both menus (Library said "Show in folder"). Menus go Edit, Rename, the rest, Reveal in File Explorer last.
