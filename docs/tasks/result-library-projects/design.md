# DUB-160: slips in Result, Library and Projects

Ten findings of the 24 December tests, picked on 26 Dec. Jakub: "3. sure add sorting by date and title, the default should be date (from newest to oldet). Also apply this to projects table (except use edit date)", and "rest is okay".

**Result**

- **181** An export without Dubbed video says "Exported without a video", for the host and the players.
- **68** Export is the bright button until the game is exported to the chosen folder, then a plain one.

**Library**

- **107** Pressing Name or Saved sorts by it, and pressing it again turns the order round. Saved, newest first, is the default. Projects does the same with Name and Edited. Each table keeps its order. Edited changes with the name, the characters, the lines and the video, not with opening or playing the project.
- **185** Reveal in File Explorer says "Can't find the video. It may have been moved or deleted.", as Play does.

**Projects**

- **83** A search without a match says "No projects with “…”", as Settings does. So do Library and the editor's Lines.
- **96** The Name column's edge has a line. The table must never scroll sideways (Jakub, 20 Dec), so in a wide window the other columns share the free room, and Name can take it from them. In a small window Name has it all already.
- **172** The tables' titles can't be selected, which is what broke the next drag.
- **139** The adapter turns what yt-dlp and FFmpeg say into plain words; their own go to the log. The places of the errors stay.
- **167** Back and Forward go past the editor of a project that isn't in Projects any more.
- **146** A length over 24 hours is damage. A project file like that is refused, a project in the folder gets its length from its video again, and New project refuses such a video.

## Tests

`tests/ui/result-library-projects.test.tsx`, `tests/contract/core_project.rs`, and inline in `project-folder` and `yt-dlp`.
