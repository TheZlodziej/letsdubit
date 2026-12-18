# Plan: DUB-13

1. Core `export.rs`: `plan` (kept takes at their moved start, ducks merged with 100 ms either side, voice files numbered per character and player, lines left with the original voice), `file_name`, `folder_name`, `srt`, `vtt`.
2. `Media::mix` and its FFmpeg adapter: the takes are read in the filter (`amovie`, relative to the takes folder, so no long command line), the playback copy's sound turned down with `volume ... enable=between(...)`, `amix` without normalising, the picture copied.
3. Desktop `export.rs`: `export_info`, `export_run` (own thread, `export` progress events, folder remembered in `export-folder.txt`), `export_show`. Who played what comes from the lobby's cast.
4. UI: `ExportPort`, the Export screen (H6), Result in the sidebar while recording, End recording and Finish (dubbing alone) open it.
