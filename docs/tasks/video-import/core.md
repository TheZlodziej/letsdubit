# Core: Import a video and make the playback proxy

Core sentence: The host picks a video in Projects and gets a project with a playback copy that every screen can play, listed again after a restart.

## Acceptance criteria

AC1 Given H1 Projects, when the host presses New project and picks a video, then a row named after the file appears at once with "Making playback copy N%", and the rest of the app stays usable.
AC2 Given the copy finishes, then the row shows Length and Edited "Just now" with Edit and Host party, and the project folder holds the original, `proxy.mp4` (H.264 + AAC, at most 720p, index at the front) and `letsdubit.json`.
AC3 Given saved projects, when the app starts, then Projects lists them newest edit first, with their length.
AC4 Given a file FFmpeg can't read, then the row says "Can't read this video" with Remove, and Remove leaves nothing on disk.
AC5 Given FFmpeg is missing, when New project is pressed, then the status bar says "FFmpeg is missing. Install it, then try again." and no row is added.
AC6 Given the app closed during the copy, when it starts again, then the row says "Playback copy unfinished" with Try again and Remove, and Try again finishes it.
AC7 Given Settings, then Storage shows the projects folder with Change, and new projects go to the folder picked there.
AC8 Given H1 Projects in light and dark, when compared with the canvas, then layout, text and colours match (with DUB-15's changes).
AC9 client/core stays std-only; FFmpeg, JSON and the dialog sit behind ports.

## In scope

Project model and import steps in core, project folder store, FFmpeg adapter, desktop commands and progress event, Projects tab, Storage settings.

## Deferred to backlog

Edit and Host party with a project (DUB-7, DUB-9), thumbnails, rename, bundling FFmpeg.

## Modules touched (rough)

client/core (project.rs, ports), client/adapters/project-folder, client/adapters/ffmpeg, client/desktop, client/ui (features/projects, settings, ports, adapters/tauri).
