# DUB-203: A downloaded video shows its cast

Jakub, 31 Dec: "cast not showing when downloaded the video from host"

A player who downloads the dubbed video in the app gets it in Library, with an empty Cast. The app read the cast from the names of the folders under `voices/`, and since DUB-184 those aren't there unless the host ticks Voice lines. The host's own Library was right, because it's filled in while exporting.

- An export's `letsdubit.json` now has `cast`: the same names, in the same order, as the host's Library shows.
- Library reads it from there, for a download and also when a damaged list is made again (DUB-145).
- An export without `cast`, from an older app, is read from `voices/` as before. A video downloaded without either doesn't say who played whom, so its Cast stays empty: the host exports again with the new app and the player downloads it again.

Tests: `a_download_without_voice_lines_still_says_its_cast` in `client/desktop/src-tauri/src/export.rs`.
