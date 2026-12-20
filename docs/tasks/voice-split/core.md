# DUB-56 core

- `ports::Separator` (new): `voices(sound, voices_out, background_out, progress)` splits a WAV into speech and the rest;
  `speakers(wav_16k, a_out, b_out)` splits a 16 kHz mono WAV into two speakers.
- `ports::Speakers::print(wav_16k, spans) -> Vec<f32>`: one voice print for those spans (CAM++, already loaded).
- `ports::Media::sound(video, out)`: the video's sound as a 44.1 kHz stereo WAV. `Media::mix_split(video, background,
  voices, cuts, takes, out, progress)`: the background, the voices silent in `cuts`, and each take laid down.
- `original::Speech`: each found line's speech span, saved by `speech::find` next to the script (`speech.txt`, dropped
  with the other made files when the video is cut). `original::span(line, speech)`: that span inside the line, or the
  whole line when there is none or the line was moved off it.
- `export::plan(script, takes, who, speech, muted)` also returns `cuts` (speech spans of lines with a kept take and of
  muted characters, merged) and `splits: Vec<Split { from_ms, to_ms, keep }>` (where a cut span overlaps the speech of
  a line that stays; `keep` is that line's character). Muted characters' takes are left out of `takes`. `ducks` now
  follow speech spans too.
- `original::alone(script, speech, character)`: the spans where only that character speaks, for their print.
- `original::pick(keep, other, a, b) -> Option<bool>`: whether speaker `a` (else `b`) is `keep`'s, by cosine
  similarity; `None` under `PICK_MARGIN`.
- `original::split(store, media, separator, id, progress)`: makes `voices.wav`, `background.wav` and `voices16.wav`
  once. `original::patches(...)`: runs each split, returns the WAVs to lay back in and the cuts that are left (a
  split that can't be picked is taken out of the cuts).
- `speech::SPLIT`: the two model files, apart from `MODEL`; `speech::split_ready(dir)`.
- `project::Project::muted: Vec<String>` (character ids).

Adapters: `client/adapters/sherpa` gains `Separation` (UVR through sherpa-onnx's C API, MossFormer2 through the ONNX
Runtime C API it links) and `print`. Picked in `client/desktop`.
