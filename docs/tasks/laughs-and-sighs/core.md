# DUB-30 core

- `detect::SoundKind` (Laugh, Sigh, Gasp, Cry, Scream, Groan): `from_tag` reads a tag's words (`(laughs)`,
  `[Laughter]`, `*sighs*`), `text` gives the line text (`*laughs*`, ...).
- `detect::split_sounds(words)`: tags (one or more words inside `()`, `[]` or `**`) are taken out of the words;
  those naming a sound become `Sound { start_ms, end_ms, kind }` from the tag's first word's start to its last
  word's end; other tags are dropped.
- `detect::join_sounds(sounds)`: same kind, at most `SOUND_GAP_MS` (500) apart, joined; time order.
- `detect::script(words, turns, sounds, length)`: spoken lines as before; each sound minus the time spoken lines
  cover, if `SOUND_MIN_MS` (300) or more is left, is a line for the voice heard there. Lines and characters are
  numbered in time order across both.
- `speech::find` passes Whisper's words through `split_sounds`. No new port, model or step.
