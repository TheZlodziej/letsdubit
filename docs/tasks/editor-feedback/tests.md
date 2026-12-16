# Tests: Editor feedback, 16 Dec (DUB-19)

| Point | Test |
| --- | --- |
| Undo cuts | line-editor.test.tsx "ctrl+z doesnt work on cutting video" |
| Video pane width | line-editor.test.tsx "the video pane needs larger min width…"; checked in my app: controls fit at 1280 and 1000 px with the lines panel at its widest |
| Rename icon | line-editor.test.tsx "rename cannot have the same icon as edit" |
| Quality | youtube-import.test.tsx "YouTube import should allow quality selection"; yt-dlp "lists_the_heights_a_video_has…" and the -f check; core_project link test (the pick reaches the download); project-folder keeps it. Real download at 360p: 360 px high (quality.png shows the editor before it; the dialog listed 2160p to 144p) |
