# Design: Editor feedback, 16 Dec (DUB-19)

Core sentence: Cutting in the line editor can be undone, the video pane never hides its controls, Rename looks different from Edit, and a YouTube link can be downloaded at a picked quality.

## What changes

1. Ctrl+Z and Ctrl+Y undo and redo marking a part to cut and bringing one back, in the same history as line changes.
2. The video pane has a minimum width that fits all of its controls; the lines panel gives way to it.
3. Rename gets its own icon (a text cursor), so it doesn't look like Edit (the pencil).
4. YouTube import: the look-up lists the heights the video has; New project offers Quality (default: the highest up to 1080p, as before). The download keeps to that height, and Retry uses it again.

## Modules touched

client/core (ports: LinkInfo.heights, VideoSource::fetch max height; project Link), client/adapters (yt-dlp, project-folder), client/desktop, client/ui (EditorScreen, Icon, NewProjectDialog, ports, adapters).
