# DUB-56 tests

Failing now (the functions are there with `todo!()`, the UI isn't):

- `client/core/src/original.rs`: speech spans written and read back; found spans are the lines before padding; a
  padded line speaks only in its found span; no span means the whole line; the span follows edges the host moved;
  where a character is alone; picking the voice more like the kept character, too alike, one voice and silence.
- `client/core/src/export.rs`: the original is turned down around the speech of each dubbed line (changed: was around
  the take); a dubbed line and one that stays spoken at once give a split; padded lines that only touch don't; a
  muted character is cut and their takes left out, and is silent at every level.
- `tests/contract/core_original.rs` (fake tools): the sound is split once and the whole sound isn't kept; the voice
  that stays is laid back into the overlap (either of the two); an overlap that can't be told apart keeps both; a
  character who never speaks alone isn't split; where only the dubbed character speaks nothing is laid back.
- `tests/contract/core_speech.rs`: finding lines saves where each is spoken.
- `tests/ui/voice-split.test.tsx`: Export lists the characters with Mute / Unmute, starts from the saved choice, sends
  the muted ones; no slider once the voices are split, the slider without the models; "Splitting voices from music".

Written with their code (they need it to compile):

- `client/adapters/ffmpeg`: the split mix's filter (background whole, voices silent in the cuts, takes and patches
  laid down); `sound` and `speech_of` on a made WAV.
- `client/adapters/project-folder`: a cut video drops the split files and the speech spans; `muted` is saved.
- `client/adapters/sherpa`: with the models in `LETSDUBIT_MODELS` (skipped without): music under a voice comes out in
  the background; two voices at once come out as two; a print of the same voice is closer than of another.
- `tests/contract/core_speech.rs`: the split files download with the model and don't hold up finding lines.
- `tests/architecture`: unchanged, and must stay green (core std-only; ONNX stays inside the sherpa adapter).
