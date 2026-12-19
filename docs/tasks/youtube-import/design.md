# DUB-16 New project from a YouTube link

Branch `feat/DUB-16-youtube-import`, stacked on DUB-7.

Jakub (14 Dec): "YouTube URL in New project, with start and end marks so only that part downloads." "I want everyone to have it installed right away when they install the app": the programs ship with the app, and only the speech model downloads inside it.

## What the host gets

- New project has two sources: **File** (as now) and **YouTube link**.
- YouTube link: paste a link. The app looks it up and shows the same preview as a picked file (picture, length, title), and Name defaults to the title.
- **From** and **To** (optional, like 1:23 or 1:23.4) keep only that part. Empty From is the start; empty To is the end. To must be after From and inside the video.
- Create project downloads that part. The row says "Downloading from YouTube" with progress, then the playback copy and finding lines as now. If the download fails, the row says why and offers Try again.

## How

Programs bundled with the app as Tauri sidecars (`bundle.externalBin`), next to the app's exe:

- `yt-dlp.exe` (public domain) downloads the part.
- `deno.exe` (MIT): yt-dlp needs a JavaScript runtime to solve YouTube's challenges (yt-dlp wiki, EJS).
- `ffmpeg.exe`, `ffprobe.exe` (LGPL build): used by yt-dlp to cut and join, and by the app as before. `THIRD-PARTY.txt` ships with the app, crediting each program and linking FFmpeg's source.

`pnpm sidecars` fetches them into `client/desktop/src-tauri/binaries` (git-ignored) before a build. A debug build takes yt-dlp and Deno from that folder, and FFmpeg from PATH (or `LETSDUBIT_FFMPEG_DIR`); without them it falls back to PATH.

yt-dlp breaks when YouTube changes. On first use the app copies yt-dlp into `<data>/tools`; when a download fails it runs `yt-dlp -U` there once and tries again. New app versions bring a fresh copy.

Core (standard library only):

- Port `VideoSource`: `look(url) -> {title, length_ms}` and `fetch(url, from_ms, to_ms, out, progress)`.
- `youtube::parse_link(text)` accepts youtube.com/watch?v=, youtu.be/, youtube.com/shorts/ and m.youtube.com links and keeps just the video id; anything else is refused before anything runs.
- `youtube::check_part(from, to, length)` for the From and To rules.
- Import: the project starts in state Downloading; the file goes to the project's folder as `source.mp4`; then the existing import (playback copy, find lines).

Adapter `client/adapters/yt-dlp` runs the program: `--download-sections *from-to`, `--force-keyframes-at-cuts`, `-f bv*[height<=1080]+ba/b`, `--merge-output-format mp4`, `--js-runtimes deno:<path>`, `--ffmpeg-location <dir>`, `--newline` progress. No library types cross the port.

## Large videos (19 Dec)

Jakub: "When youtube video is large it just fails with weird error. Can you make it never fail no matter the size?"

Cutting the part while downloading is FFmpeg's work, and on a long part it loses YouTube's connection: 15 minutes of a 1080p video came out with sound and no picture, and yt-dlp still reported success. So:

- A part of up to 2 minutes still comes straight from the network, over plain https only.
- A longer part, or a short one that fails, downloads the whole video with yt-dlp's own downloader (which goes on where it stopped, up to 30 times) and is cut on this PC without converting. The whole file is deleted after the cut.
- Every download is checked with ffprobe: no picture, or one that stops early, is a failure.
- A stopped or failed download leaves no pieces behind.
