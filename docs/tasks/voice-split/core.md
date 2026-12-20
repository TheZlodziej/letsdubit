# DUB-56 core

- `ports::Separator` (new): `voices(sound, voices_out, background_out, progress)` splits a WAV into speech and the rest;
  `speakers(wav_16k, a_out, b_out)` splits a short 16 kHz mono span into two speakers.
- `ports::Speakers` gains `print(wav_16k, spans) -> Vec<f32>`: one voice print for those spans (CAM++, already loaded).
- `script::Line` gains `speech: Option<(u64, u64)>`: when the character really speaks, set by `detect::pad` before it
  pads; `None` in older projects, then `original::speech(line, loudness)` finds it in the voices track.
- `original::takes(script) -> Vec<OriginalTake { line, from_ms, to_ms, split: Vec<(u64, u64)> }>`: each line's speech span
  and the parts of it that overlap another line's speech span (to be split).
- `original::pick(a, b, keep) -> Option<bool>`: which of two prints is the character's (cosine similarity), `None` when
  the margin is under `MATCH_MARGIN`; the span then keeps both voices.
- `take::Takes` gains original takes (`Take::original: bool`); a character on Original voice has them kept.
- `export::plan(script, takes, who, muted)`: `takes` holds every kept take, original ones included, minus muted
  characters'. Without original takes (old project, no models) it returns `ducks` and `shared` as today,
  but each duck covers the take's loud part (`take::loud_span`, silence trimmed at both ends), not its whole length.
- `ports::Media::mix` gains the background file; when given, the video's sound isn't used and no ducks apply.
- `speech::MODEL` gains the separation files; `speech::Step::Splitting` is the new step after `Voices`.
- `project::Project` saves `muted: Vec<String>` (character ids).

Adapters: `client/adapters/sherpa` (voices and background through the C API; `print`), new
`client/adapters/onnx-separate` (MossFormer2 through `ort`). Picked in `client/desktop`.
