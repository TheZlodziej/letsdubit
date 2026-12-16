# Plan: Import a video and make the playback proxy

Summary: core owns the project record and the import steps; a folder store and
an FFmpeg adapter do the disk and video work; the desktop runs an import on a
thread and sends progress events; the UI lists projects and drives the pickers.

| Module / file | Change |
| --- | --- |
| client/core/src/project.rs | `Project`, `ProjectState` (Copying, Ready, Unreadable, Unfinished), `start_import`, `finish_import`, `list_projects`, `remove_project`, `name_from_file` |
| client/core/src/ports | `ProjectStore` (list, save, remove, copy the original in, paths), `Media` (available, length, make proxy with progress), `Clock` |
| client/adapters/project-folder | `ProjectStore`: one folder per project with `letsdubit.json` (serde_json), `original.<ext>`, `proxy.mp4` |
| client/adapters/ffmpeg | `Media` with the ffprobe and ffmpeg command-line tools (H.264 + AAC, at most 720p, faststart, `-progress`) |
| client/adapters/system-clock | `Clock` from the system time |
| client/desktop/src-tauri | commands `projects_list`, `project_create`, `project_retry`, `project_remove`, `projects_folder`, `projects_set_folder`; `project` event with progress; dialog plugin |
| client/ui/src/ports | `ProjectsPort`, `Project`, `PickerPort` |
| client/ui/src/adapters/tauri | both ports (`@tauri-apps/plugin-dialog` stays here) |
| client/ui/src/features/projects | H1 Projects list: New project, rows (ready, copying N%, unreadable, unfinished), Edit and Host party (disabled until DUB-7/9), Try again, Remove |
| client/ui/src/features/settings | Storage: Projects folder with Change |

Interfaces: ProjectStore, Media, Clock (core); ProjectsPort, PickerPort (UI).
New dependencies: tauri-plugin-dialog (desktop), @tauri-apps/plugin-dialog (UI Tauri adapter). Tool: FFmpeg on PATH.
Commit order: 1. core 2. adapters 3. desktop 4. UI 5. Settings Storage.
Decisions made without asking:
- Proxy format: H.264 + AAC MP4, height at most 720, `+faststart`. WebView2, WKWebView, WebKitGTK and browsers all play it (the M0 spike was never run).
- Changing the projects folder applies at once, like Regenerate, and does not move old projects.
- FFmpeg comes from PATH (or `LETSDUBIT_FFMPEG_DIR`) until bundling is done.
