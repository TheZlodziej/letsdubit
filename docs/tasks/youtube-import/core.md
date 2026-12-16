# Core: New project from a YouTube link

Core sentence: The host pastes a YouTube link, sees the video, keeps just the part between From and To, and that part is downloaded and becomes a project like a picked file, with yt-dlp, Deno and FFmpeg shipped in the app.

## Acceptance criteria

AC1 Given a pasted YouTube video link (watch, youtu.be, shorts, live, embed; www, m, music), then it's looked up and shows the picture, length and title; Name defaults to the title.
AC2 Given anything else (another site, a playlist or channel, a live stream, a private video), then it's refused with why, before yt-dlp downloads anything.
AC3 Given From and To, then empty means the start and the end; the part must be inside the video and at least 1 s; only that part is downloaded, as MP4.
AC4 Given Create, then the row says Downloading from YouTube with progress and has no Edit; then the playback copy and line finding run as for a file; the download is removed afterwards.
AC5 Given a failed or stopped download, then the project is Unfinished with why and can be tried again; no half file is kept. A failing yt-dlp updates itself once and retries.
AC6 Given the YouTube tab, then it's a panel (not a drop zone) with the YouTube mark; Paste and Ctrl+V anywhere in New project take a link.
AC7 Given a fresh checkout or an installed app, then yt-dlp, Deno and FFmpeg are there without the user installing anything (`pnpm dev:desktop` and `pnpm build` fetch them; the installer carries them with THIRD-PARTY.txt).
AC8 client/core stays std-only; yt-dlp sits behind the VideoSource port in its own adapter crate.

## Modules touched

client/core (youtube.rs, project.rs, ports), client/adapters (yt-dlp, project-folder), client/desktop (commands, sidecars), client/ui (NewProjectDialog, ProjectsView, ports, adapters), scripts/sidecars.mjs.
