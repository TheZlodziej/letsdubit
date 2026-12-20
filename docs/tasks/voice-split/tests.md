# DUB-56 tests

Written failing first (the functions were there with `todo!()`, the UI wasn't), then changed with the design
(Jakub, 20 Dec 16:15: every line's original voice is a take in the project):

- `client/core/src/original.rs`: speech spans written and read back; found spans are the lines before padding; a
  padded line speaks only in its found span; no span means the whole line; the span follows edges the host moved;
  where a character is alone; picking the voice more like the kept character, too alike, one voice and silence; two lines spoken at once each
  get their own voice or share it.
- `client/core/src/export.rs`: the original is turned down around the speech of each dubbed line (changed: was around
  the take); a muted character's takes are left out, and they're silent at every level; lines nobody recorded are
  placed as Original voice takes.
- `tests/contract/core_original.rs` (fake tools): the sound is split once and the whole sound isn't kept; every
  line gets its own take in the project; lines spoken at once each get their own voice; voices that can't be told
  apart are shared; takes are made again only for lines that changed; the dubbed video's voices leave out the takes
  that don't stay, and sound as the original did when all stay; preparing splits and makes the takes once, and
  again only after an edit (merged characters get their takes as the kept character).
- `tests/contract/core_speech.rs`: finding lines saves where each is spoken.
- `tests/ui/project-update.test.tsx`: an older project opened in the editor is covered by "Updating project" with
  its progress, takes no keys or buttons until it's done, and an up-to-date one shows nothing; the list's progress
  messages.
- `tests/ui/voice-split.test.tsx`: Export lists the characters with Mute / Unmute, starts from the saved choice, sends
  the muted ones; no slider once the voices are split, the slider without the models (and where to get them);
  "Splitting voices from music", on Export and in a new project's row; Settings names the voice split model and what it's for,
  the download's progress is on the models' one row, they can be removed after asking; a project can't be made
  until they're here.
- `tests/ui/projects.test.tsx`, `find-lines.test.tsx`, `model-progress-and-move.test.tsx`, `setup-wizard.test.tsx`:
  the model picker's tests rewritten for one set of models (no choice, no Add a model file, one Download).
- `tests/contract/core_speech.rs`: every file comes from this repo's release, and from its source when the release
  doesn't have it. `tests/deploy/models-release.test.ts`: the Publish models workflow copies exactly the app's files.

Written with their code (they need it to compile):

- `client/adapters/ffmpeg`: the split mix's filter (background and voices whole, takes laid down); `sound` and `speech_of` on a made WAV.
- `client/adapters/project-folder`: a cut video drops the split files, the speech spans and the original takes; `muted` is saved.
- `client/adapters/sherpa`: with the models in `LETSDUBIT_SPLIT_TEST` (skipped without): music under a voice comes out in
  the background; two voices at once come out as two; a print of the same voice is closer than of another.
- `tests/contract/core_speech.rs`: the split files download with the model and don't hold up finding lines.
- `tests/architecture`: unchanged, and must stay green (core std-only; ONNX stays inside the sherpa adapter).
