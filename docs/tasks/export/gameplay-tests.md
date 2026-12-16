# Gameplay test: DUB-13

1. Host a party, a player records and keeps a line, the host presses End recording: Export opens with sizes and the folder tree.
2. Export. The button counts up; the footer then says Saved to the folder, with Show folder.
3. The folder holds the dubbed video, the original, subtitles (SRT, VTT), the voices per character and player, and letsdubit.json.
4. Play the dubbed video: the take is heard where it was recorded; the original is quieter under it and as before elsewhere.

## Run on 16 Dec (my copy, two desktop apps, local server; export folder in my scratch space)

- End recording opened Export: Dubbed video 2.9 MB, Subtitles 1.5 KB, Voice lines 686 KB, Original video 4.6 MB, total 8.2 MB, "9 lines use the original voice". Pass.
- Export finished in a few seconds: "Saved to ...\Three voices 2026-12-16". Pass.
- Folder: `Three voices (dubbed).mp4` (h264 + aac, 33.06 s like the project), `original/Three voices.mp4`, `subtitles/dubbed.srt|vtt` (lines in time order), `voices/Voice 1, Sam/001.wav`, `letsdubit.json` (l1 at 1302 ms). Pass.
- Listening by ear is Jakub's (the FFmpeg test measures the ducking). No console errors.

![Export](export.png)
