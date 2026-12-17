# DUB-30 tests

- `client/core/src/detect.rs`: tags read as sounds and others not; tags split out of the words (one word or several,
  other tags dropped); sounds joining; sound lines in time order with their voice; laughing while talking stays in
  the spoken line (covered, trimmed, too short).
- `client/adapters/whisper`: non-speech tags are not suppressed, and the prompt has tags in it.
- `tests/contract/core_speech.rs`: a `(laughs)` Whisper writes after "No!" becomes a line; the steps and the
  downloaded files are as before DUB-30.
