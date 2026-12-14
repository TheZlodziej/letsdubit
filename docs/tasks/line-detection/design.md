# DUB-7 Detect lines and characters

Branch `feat/DUB-7-line-detection`, stacked on DUB-8 (it fills the line editor's script).

## What the host gets

In the line editor, **Find lines** writes down what is said in the video, tells the voices apart and fills the draft with characters (Voice 1, Voice 2, …) and their lines. Nothing is saved until the host presses Save, so Discard brings the old lines back.

- Hints, as on the canvas (Analyze artboard): how many characters (detect, or exactly 2–8) and the spoken language (detect, or one picked).
- Steps with progress, as on the canvas: Get the sound, Write down what is said, Tell the voices apart, Group lines into characters. Cancel stops it.
- If the project already has lines, it asks before replacing them.
- Settings has a **Speech model** group: one model (Jakub picked the accurate one), its size, Download with progress, and Ready once it's there. Find lines offers the download too.

## How

Speech-to-text: whisper.cpp `whisper-cli`, model `ggml-large-v3-turbo-q5_0.bin` (574 MB), word timestamps (`-ml 1 -sow -oj`).
Voices: sherpa-onnx offline speaker diarization (pyannote segmentation 3.0, 7 MB; 3D-Speaker CAM++ embedding, 30 MB), linked into the desktop app by the official `sherpa-onnx` crate.

Everything is downloaded once into `<data>/models` (about 620 MB): the model files, and `whisper-cli` from the whisper.cpp release (CPU build, 9 MB). `DUBPARTY_WHISPER_DIR` points at another `whisper-cli`, like `DUBPARTY_FFMPEG_DIR`.

Core (standard library only) owns the rules; each library sits behind a port:

- `Media::speech(video, wav)`: 16 kHz mono WAV of the playback copy (FFmpeg, cached as `speech.wav`).
- `SpeechToText::words(wav, language) -> [Word{start, end, text}]` (whisper-cli adapter).
- `Speakers::turns(wav, count) -> [Turn{start, end, speaker}]` (sherpa-onnx adapter).
- `Downloader::fetch(url, file)` and `unpack(archive, dir)` (HTTP adapter, ureq; unpacking by the system `tar`).
- `detect::script(words, turns, length)`: each word goes to the voice it overlaps most; a new line starts when the voice changes, after a pause of 0.8 s, or after 12 s; voices become characters in order of first line, with the editor's palette.

## Not in this task

GPU builds, a choice of models, YouTube links (next), re-running on part of a video.
