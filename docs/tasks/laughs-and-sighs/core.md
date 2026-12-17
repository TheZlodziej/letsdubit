# DUB-30 core

- `detect::SoundKind` (Laugh, Sigh, Gasp, Cry, Scream, Groan): `from_label` maps AudioSet label names, `text` gives
  the line text (`*laughs*`, ...).
- `detect::Sound { start_ms, end_ms, kind }`, `join_sounds(windows)`: same kind, at most `SOUND_GAP_MS` (500) apart,
  joined; time order.
- `detect::script(words, turns, sounds, length)`: spoken lines as before; each sound minus the time spoken lines
  cover, if `SOUND_MIN_MS` (300) or more is left, is a line for the voice heard there. Lines and characters are
  numbered in time order across both.
- `ports::Sounds::sounds(wav, progress)`: tagged windows. `speech::find_and_save` takes it, runs it after voices
  as `Step::Sounds`, and joins the windows.
- `speech::MODEL[3]`: CED tiny, downloaded and removed with the voice files; `sound_model(models)`.
