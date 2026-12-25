# DUB-7 Detect lines and characters

Branch `feat/DUB-7-line-detection`, stacked on DUB-8 (it fills the line editor's script).

## What the host gets

Jakub (14 Dec): lines are found when a project is made, not in the editor, and the editor waits for it.

- New project takes hints, as on the canvas (Analyze artboard): how many characters (detect, or exactly 2–8) and the spoken language (detect, or one picked).
- After the playback copy, the project row shows the steps with progress: Getting the sound, Writing down what is said, Telling the voices apart, Grouping lines into characters. There is no Edit until it's done (0 lines is fine); then the characters (Voice 1, Voice 2, …) and their lines are saved with the project.
- If it fails, the row says why and offers Try again.
- The model is downloaded once. New project offers the download (Create waits for it), and Settings has a **Lines recognition** group: "Lines recognition model", Downloaded (611 MB) or Download with progress. No model names.

## How

Speech-to-text: whisper.cpp, built from source into the desktop app by `whisper-rs`, model `ggml-large-v3-turbo-q5_0.bin` (574 MB), one word per segment (`max_len 1`, `split_on_word`, token timestamps).
Voices: sherpa-onnx offline speaker diarization (pyannote segmentation 3.0, 7 MB; 3D-Speaker CAM++ embedding, 30 MB), linked into the desktop app by the official `sherpa-onnx` crate.

Only model files are downloaded, once, into `<data>/models` (about 611 MB). The app never downloads programs.

Building needs CMake and LLVM (whisper-rs reads whisper.cpp's headers with libclang). sherpa-onnx only ships Windows libraries built with the static C runtime, so Windows builds link it statically everywhere (`.cargo/config.toml`).

Core (standard library only) owns the rules; each library sits behind a port:

- `Media::speech(video, wav)`: 16 kHz mono WAV of the playback copy (FFmpeg, cached as `speech.wav`).
- `SpeechToText::words(wav, language) -> [Word{start, end, text}]` (`client/adapters/whisper`).
- `Speakers::turns(wav, count) -> [Turn{start, end, speaker}]` (`client/adapters/sherpa`).
- `Downloader::fetch(url, file)` and `unpack(archive, dir)` (`client/adapters/http-download`, ureq; unpacking by the system `tar`).
- `detect::script(words, turns, length)`: each word goes to the voice it overlaps most; a voice's words are one line until it pauses for 1 s, whoever speaks in between, or the line runs 20 s (changed 17, 19 and 23 Dec); voices become characters in order of first line, with the editor's palette.

## Not in this task

GPU builds, a choice of models, YouTube links (next), re-running on part of a video.
