# DUB-167: The missing Save, Stop and Cancel buttons

Jakub, 26 Dec, on ten findings that need a new button or a bit of text: "2. no, use shortcuts 3. no, keep them there 6. host decides what they get and we should keep it that way. 7. sure but the players should still see that they are waiting for the host to export. rest is good". So undo, Split and Duplicate, and the players' ZIP stay as they are.

- **94** "Leave without saving?" gets **Save**: it saves as the screen's own Save does, then leaves (or closes the window). What can't be saved keeps you there, with the reason. Marked parts of the video still ask first, and it leaves once the new video is made, so closing the window doesn't cut it off.
- **30** Progress gets a plain **Cancel the game**. It asks what leaving a recording already asks.
- **33** A player with a character who leaves the lobby: "Marek left. Tom keeps the original voice." in yellow, until someone plays Tom. The notification on other screens says the same. Not for someone the host removed: that dialog said it.
- **56** The host's Result says "Press Export to make the dubbed video." The players' says "Waiting for the host to export", as before.
- **64** The video on the host's Result and in Library gets the players' **Subtitles** button, when Subtitles was exported.
- **134** A running export gets **Stop**. Nothing half made is left, the last export stays, and the players get that one back, or wait for the host as before. Once the export is in its place it can't be stopped.
- **98** Settings gets **About**: the app's version and its shortcuts.

Found on the way: the app's players had the Subtitles button but no subtitles. A page may not read a video's subtitles from the address the app serves files at, so the page now gets them as its own.

Tests: `tests/ui/missing-buttons.test.tsx`, and in `client/adapters/ffmpeg` and `client/desktop/src-tauri/src/export.rs`.
