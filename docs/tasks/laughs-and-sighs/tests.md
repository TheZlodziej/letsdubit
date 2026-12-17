# DUB-30 tests

- `client/core/src/detect.rs`: labels kept and left out, windows joining, sound lines in time order with their voice,
  laughing while talking stays in the spoken line (covered, trimmed, too short).
- `client/core/src/speech.rs`: removing the model takes the sound model too.
- `tests/contract/core_speech.rs`: a found laugh becomes a line after "No!", the Sounds step runs between Voices and
  Group, the sound model downloads (and unpacks) with the rest.
