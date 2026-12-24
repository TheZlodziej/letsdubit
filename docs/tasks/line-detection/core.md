# Core: Find lines

Core sentence: When the host makes a project, its characters and timed lines are found in the video and saved with it before it can be edited, using a model downloaded once.

## Acceptance criteria

AC1 Given the model, when the host creates a project, then after the playback copy its row shows the steps (Getting the sound, Writing down what is said, Telling the voices apart, Grouping lines into characters) with progress and no Edit; then Voice 1, Voice 2, … and their lines are saved and Edit appears, also with 0 lines.
AC2 Given hints, then Characters (detect or exactly 2–8) and Spoken language (detect or one picked) reach the speech and voice models.
AC3 Given a failure, then the row says why and offers Try again; nothing half-found is saved.
AC4 Given the model is missing, then New project and Settings > Lines recognition offer Download (611 MB) with progress and Stop, and Create waits for it; a stopped or failed download starts again next time and never leaves a half file under the model's name.
AC5 Given words and voice turns, then each word goes to the voice it overlaps most; a voice's words are one line until it pauses for 1 s, whoever speaks in between, or the line runs 20 s (changed 17, 19 and 23 Dec); lines are at least 0.2 s and inside the video.
AC6 Given a clip with several speakers, then each speaker becomes one character and the lines' text matches what was said.
AC7 client/core stays std-only; whisper.cpp, sherpa-onnx and HTTP each sit behind a port in their own adapter crate.

## Modules touched (rough)

client/core (detect.rs, speech.rs, wav.rs, work.rs, ports), client/adapters (ffmpeg, whisper, sherpa, http-download), client/desktop, client/ui (features/speech, editor, settings, ports, adapters/tauri).
