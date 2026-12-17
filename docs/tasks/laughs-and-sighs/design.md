# DUB-30: Laughs and sighs as lines to dub (Jakub, 17 Dec 12:47)

Branched from `feat/DUB-29-record-editor-feedback`.

Jakub: "I'd like only *laughs* and *sighs*, etc. so when recording a dub, you can also do that".

## What changes for the user

When lines are found in a new project, laughs, sighs and similar sounds people make become lines of their own,
next to the spoken ones. Their text names the sound, in asterisks: `*laughs*`, `*sighs*`, `*gasps*`, `*cries*`,
`*screams*`, `*groans*`. Each goes to the character whose voice is heard there, like a spoken line, or is
Unassigned. They are dubbed like any other line, and can be edited, moved or removed in the line editor.

Nothing else changes: no new setting, no new screen.

## How

Whisper is trained to leave these sounds out, so it isn't used for them. sherpa-onnx, already used for telling
voices apart, also has audio tagging: a small model trained on AudioSet says which sounds are in a clip.

- **Model:** CED tiny (`sherpa-onnx-ced-tiny-audio-tagging-2024-04-19.tar.bz2`, 27 MB, from the sherpa-onnx
  releases). Downloaded with the other lines-recognition models.
- **Finding them:** the speech sound (16 kHz mono, already made) is tagged in 1 s windows every 0.5 s. A window
  counts when one of these AudioSet sounds scores at least 0.3:

  | Line text | AudioSet labels |
  |---|---|
  | `*laughs*` | Laughter, Baby laughter, Giggle, Snicker, Belly laugh, Chuckle, chortle |
  | `*sighs*` | Sigh |
  | `*gasps*` | Gasp |
  | `*cries*` | Crying, sobbing; Whimper |
  | `*screams*` | Screaming |
  | `*groans*` | Groan |

  Windows of the same kind that touch or are at most 0.5 s apart join into one sound.
- **Into lines:** a sound becomes a line unless words cover most of it (laughing while talking stays part of the
  spoken line). The part of a sound that words overlap is cut off; what is left must be at least 300 ms.
  Its character is the voice turn it overlaps most, as for words.

## Architecture

- `client/core`: a `Sounds` port (`sounds(wav, progress) -> Vec<Sound>`, `Sound { start_ms, end_ms, kind }`,
  `SoundKind`), `detect::script` takes the sounds as well, and the window joining lives in core (std only).
- `client/adapters/sherpa`: `SherpaSounds` implements `Sounds` with sherpa-onnx `AudioTagging`; it returns the
  raw tagged windows' kinds and times, mapped from label names.
- `client/desktop` (composition root) passes it to `find_and_save`.
- A new step in the progress ("Finding laughs and sighs") between voices and grouping.

## Not in this task

- Breathing, coughs, sniffs: very frequent and rarely worth dubbing.
- Finding sounds again in projects made before this (Find lines again does it, if that exists; otherwise later).
