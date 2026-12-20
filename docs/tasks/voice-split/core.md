# DUB-56 core

- `ports::Separator` (new): `voices(sound, voices_out, background_out, progress)` splits a WAV into speech and the rest;
  `speakers(wav_16k, a_out, b_out)` splits a 16 kHz mono WAV into two speakers.
- `ports::Speakers::print(wav_16k, spans) -> Vec<f32>`: one voice print for those spans (CAM++, already loaded).
- `ports::Media::sound(video, out)`: the video's sound as a 44.1 kHz stereo WAV. `Media::mix_split(video, background,
  voices, cuts, takes, out, progress)`: the background, the voices and each take laid down, nothing turned down.
- `original::Speech`: each found line's speech span, saved by `speech::find` next to the script (`speech.txt`, dropped
  with the other made files when the video is cut). `original::span(line, speech)`: that span inside the line, or the
  whole line when there is none or the line was moved off it.
- `original::split(store, media, separator, id, progress)`: makes `voices.wav`, `background.wav` and `voices16.wav`
  once.
- `original::make_takes(store, media, separator, speakers, id, script, speech, progress)`: every line's original voice
  as `original/NNN.wav`, listed in `original/index.txt` (`id, from, to, character`). Lines spoken at once are split
  into two speakers (kept as `original/split-<from>-<to>-a/b.wav`) and shared out by `pick` and `share`.
  `original::takes`, `takes_made` (every line has one for the time and character it has now).
- `original::alone(script, speech, character)`: the spans where only that character speaks, for their print.
- `original::pick(keep, a, b) -> Pick { A, B, Neither, Unsure }`: which split voice is the character's, by cosine
  similarity. `original::share(first, second) -> (Part, Part)`: what each of the two lines gets (`A`, `B`, `Both`,
  `Half`, `Nothing`); unsure on both sides is half each.
- `original::prepare(store, media, separator, speakers, id, script, speech, progress(Stage, percent))`: `split`, then
  `make_takes` when `takes_made` says no. Run after lines are found, after the script is saved and before Export.
- `original::bed(store, id, stays, out)`: the voices of the dubbed video: what is said in no line, plus the original
  take of each line that stays, with 5 ms fades.
- `export::plan(script, takes, who, speech, muted)`: muted characters' takes are left out; `originals` places each
  line nobody recorded (and nobody muted) as `<Name>, Original voice/NNN.wav`. Without the split it also gives
  `ducks` (now around speech spans) and `silent` (muted characters' speech).
- `speech::SPLIT`: the two model files, apart from `MODEL`; `speech::split_ready(dir)`, `split_bytes(dir)`.
- `project::Project::muted: Vec<String>` (character ids).

Adapters: `client/adapters/sherpa` gains `Separation` (UVR through sherpa-onnx's C API, MossFormer2 through the ONNX
Runtime C API it links) and `print`. Picked in `client/desktop`.
