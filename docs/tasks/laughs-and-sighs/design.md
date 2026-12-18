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

Whisper, which already writes down what is said (Jakub, 17 Dec 17:54: "weren't you supposed to use the whisper for
this?"). No new model and no new step in the progress.

- **Letting Whisper write sounds:** whisper.cpp leaves out non-speech tags unless told otherwise, so
  `suppress_nst` is turned off, and the prompt it starts from is a short line with tags in it
  (`(laughs) Oh. (sighs)`), which nudges it to write them. It will still miss some; those can be added by hand in
  the line editor.
- **Reading the tags:** a word, or several words, in round or square brackets or asterisks is a tag. Tags naming
  a laugh, sigh, gasp, cry, scream or groan become sounds; any other tag (`[Music]`, `(applause)`) is left out of
  the lines.

  | Line text | Tags (any case, any form of the word) |
  |---|---|
  | `*laughs*` | laugh, laughs, laughing, laughter, chuckles, giggles |
  | `*sighs*` | sigh, sighs, sighing |
  | `*gasps*` | gasp, gasps, gasping |
  | `*cries*` | cries, crying, sobs, sobbing, whimpers |
  | `*screams*` | scream, screams, screaming |
  | `*groans*` | groan, groans, groaning |

  A sound lasts as long as Whisper's tag does. Sounds of the same kind at most 0.5 s apart join into one.
- **Into lines:** as before: a sound becomes a line unless words cover most of it; the part words overlap is cut
  off and what is left must be at least 300 ms. Its character is the voice turn it overlaps most.

## Architecture

- `client/core` (std only): `detect::SoundKind::from_tag`, `detect::split_sounds(words) -> (words, sounds)`,
  `join_sounds`, and `detect::script(words, turns, sounds, length)`. `speech::find` splits Whisper's words.
- `client/adapters/whisper`: `suppress_nst` off and the prompt.
- Nothing else: no new port, model, download or progress step.

## Not in this task

- Breathing, coughs, sniffs: very frequent and rarely worth dubbing.
- Finding sounds again in projects made before this.
