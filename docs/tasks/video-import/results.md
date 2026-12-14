# Results: Import a video and make the playback proxy

Checked in a desktop build of this branch (own profile folder through
`DUBPARTY_DATA_DIR`), FFmpeg 7.1 from PATH, a 90-second 1080p test video.

| AC | Result |
| --- | --- |
| AC1 | Pass. New project opens the system picker ("Pick a video", cancelling adds nothing). The row appeared at once with "Making playback copy" and the percentage (screens/projects-copying-dark.png) |
| AC2 | Pass. Finished in about 10 s: 1:30, Just now, Edit and Host party. The folder holds `original.mkv`, `proxy.mp4` (h264 720p + aac, 90.03 s) and `dubparty.json` (screens/projects-ready-*.png) |
| AC3 | Pass. After a restart both rows are listed, newest first |
| AC4 | Pass. A text file named .mp4 says "Can't read this video"; Remove asks first and deletes its folder (screens/projects-remove-dark.png) |
| AC5 | Pass in component tests (FFmpeg is installed on this PC) |
| AC6 | Pass in core and component tests |
| AC7 | Pass. Settings, Storage shows the folder with Change (screens/settings-storage-dark.png) |
| AC8 | Matches the canvas H1 Projects list: thumbnail block, name, Characters and Lines (empty until DUB-7), Length, Edited, Edit and Host party. The canvas's "Host a party" button in the toolbar is left out, as Host a party is a sidebar tab since DUB-15 |
| AC9 | tests/architecture passes |

Deviations:
- The percentage sits next to the progress bar and "Making playback copy" under the name, so the row needs no wide label.
- Edit is shown but off until the line editor exists. Host party starts a party without the project for now (DUB-9 adds it).
- "Long videos take a while" is not shown: the length is only known once the copy starts.
