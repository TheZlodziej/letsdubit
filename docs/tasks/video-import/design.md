# Import a video and make the playback proxy

Who: the host, in the desktop app.
Problem: there is no way to start a project. The host needs to pick a video
and get a project that the app (and later every player's browser) can play.

## Flows

1. H1 Projects, **New project**. The system file picker opens, filtered to
   video files (mp4, mov, mkv, webm, avi, m4v).
2. The host picks a file. A row appears at the top of the list at once, named
   after the file ("space-pirates-ep4.mkv" gives "space-pirates-ep4"), with
   "Making playback copy 0%" in place of the counts.
3. The app reads the video's length and makes the playback proxy in the
   background. The row's percentage goes up; the host can use the rest of the
   app meanwhile (open Settings, host a party).
4. Done: the row shows Length and Edited ("Just now"), and its actions,
   **Edit** and **Host party**. Characters and Lines stay empty until
   detection (DUB-7).
5. The project lives in its own folder under the projects folder: the
   original video copied in, `proxy.mp4`, and `letsdubit.json`.
6. Restarting the app lists every project from the projects folder, newest
   edit first.

Edge flows:
- The file is not a video FFmpeg can read: the row says "Can't read this
  video" with **Remove**; nothing is left on disk after Remove.
- FFmpeg is missing: New project says "FFmpeg is missing. Install it, then try
  again." in the status bar, and no row is added.
- The app closes during the proxy: on the next start the row says "Playback
  copy unfinished" with **Try again** and **Remove**.
- Picker cancelled: nothing happens.
- Long video (over 60 minutes): the row adds "Long videos take a while".

## Screens and states

- H1 Projects (canvas): empty state, list with ready rows, a busy row with a
  percentage, a failed row.
- H1 Settings, Storage section (canvas): Projects folder with **Change**
  (folder picker). New projects go there; moving old ones is a non-goal.

## What it touches

- client/core: `Project` (id, name, video file name, length, edited, state),
  the import steps, and ports `ProjectStore` (list, save, remove), `Media`
  (probe length, make proxy with progress) and `Clock`.
- Adapters: project folders with `letsdubit.json` (serde_json), FFmpeg as a
  command-line tool (proxy: H.264 + AAC MP4, 720p, index at the front).
- Desktop: commands to list, create, retry and remove projects, a progress
  event; Settings gets the projects folder.
- UI: Projects tab from the canvas; file and folder pickers behind a UI port
  (Tauri dialog plugin in the Tauri adapter only).

## Non-goals

- Edit (H3) and Host party with a project (DUB-9); detecting lines and
  characters (DUB-7); thumbnails; renaming; moving projects between folders;
  bundling FFmpeg with the app (it is found on PATH for now).
