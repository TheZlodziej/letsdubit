# Plan: DUB-56 mute single voices in the original

Summary: core saves every line's original voice as a take in the project and tells overlapping voices apart; the
sherpa adapter does the two splits and the voice prints on the ONNX Runtime it already links; FFmpeg mixes the
background, the original takes that stay and the recorded takes; Export lists characters with Mute.

| Module / file | Change |
| --- | --- |
| client/core/src/original.rs | new: `Speech` spans (text file), `span`, `alone`, `pick`, `share`, `split` (voices, background, 16 kHz voices, once), `make_takes` (one original take per line in `original/`, overlaps split by speaker), `bed` (the takes that stay, as one track) |
| client/core/src/export.rs | `plan(script, takes, who, speech, muted)`: ducks around speech spans, `silent`, `originals` (lines nobody recorded, as Original voice takes); muted characters' takes left out |
| client/core/src/ports | `Separator` (new); `Speakers::print`; `Media::sound`, `speech_of`, `mix_split` |
| client/core/src/speech.rs | `find` saves the speech spans; `SPLIT` files download with the chosen model, `split_ready`, `split_bytes`; `ready` (finding lines) doesn't need them |
| client/core/src/project.rs | `Project::muted` |
| client/adapters/sherpa | `Separation`: UVR through sherpa-onnx's C functions, MossFormer2 through the ONNX Runtime C API (2 s windows, each matched to the one before); `Diarization::print` with the CAM++ model |
| client/adapters/ffmpeg | `sound`, `speech_of`, `mix_split` |
| client/adapters/project-folder | `muted` in `letsdubit.json`; a cut video drops `voices.wav`, `background.wav`, `voices16.wav`, `speech.txt` and `original/`; a packed project leaves out half-made files |
| client/desktop/src-tauri/src/export.rs | with the split files: `original::split`, `make_takes`, `bed`, `mix_split`, and the original takes go into `voices/`; without: as now with the new ducks. `export_info` gains `characters` and `split`; options gain `muted` (saved); an `export-step` event |
| client/ui ports, tauri adapter | `ExportInfo.characters`, `.split`; `ExportOptions.muted`; `run(..., onStep)` |
| client/desktop/src-tauri/src/main.rs | after Find lines: `prepare_voices` with the steps `split` and `takes`; `project_script`, `project_script_save` and `project_recut` queue it |
| client/ui/src/features/speech/steps.ts, ProjectsView | the two new steps, and the list's progress worded alike ("Copying files…", "Detecting voice lines…") |
| client/ui/src/components/ProjectUpdate.tsx, `ProjectsPort.upgrade`, desktop `project_upgrade` | an older project is brought up to date when the editor, lobby or recording opens it, under a box that locks the screen |
| client/ui/src/features/export | Voices list with Mute / Unmute (the editor's icon button); slider only without the split; step labels |
| client/ui/src/features/speech, desktop `speech_model` | Settings: a line with Download for the voice split files still missing |
| tools/export-mossformer2.py | makes `mossformer2_ss_16k.onnx` from the published weights (run once, by hand) |

Interfaces: Separator (new), Speakers, Media, ProjectStore (unchanged), ExportPort.
New dependencies: none. sherpa-onnx's library already holds source separation and ONNX Runtime 1.28.2.
New model files: `UVR_MDXNET_9482.onnx` (28 MB, sherpa-onnx's releases) and `mossformer2_ss_16k.onnx` (232 MB, a
`models` release of this repo; Jakub's OK, 20 Dec 16:03).
Commit order: 1. core (plan, original) 2. ffmpeg and project-folder 3. sherpa adapter and the export tool
4. desktop export 5. UI 6. model download.

Decisions made without asking:
- Changed after G2 (Jakub, 20 Dec 16:15): the original voices are stored as takes in the project, one file per line
  in `original/`, each holding only its character. Export builds the sound from them.
- Changed again (Jakub, 20 Dec 17:36): they're made when the project is made, right after its lines are found, and
  again in the background each time the lines are saved or the video is cut (`export::queue_voices`, one at a time, behind
  the same lock as Export and cutting the video). Record and Progress still show Original voice as before.
- Character ids stay as they are (`v1`, or a generated id): they're already apart from the name, so nothing to migrate.
- Changed (Jakub, 20 Dec 17:55 and 18:12): one set of models, required (`speech::ready` is every file), with one
  Download and one Remove; no model choice, no own model file (`STT`, `choose`, `add_own` and their commands are
  gone). Each `ModelFile::url` is on this repo's `models` release; `source` is where the workflow copies it from.
  `.github/workflows/models-release.yml` fills the release; `tests/deploy/models-release.test.ts` keeps its list
  the same as the app's.
- Mute works without the split files too: the original is silent over that character's speech, music included.
- Where two voices can't be told apart, both lines' takes get the stretch at half level, so nothing is lost while
  both stay; muting or dubbing one of them leaves the other half as loud there.
- A muted character's recorded takes stay in the project and in `voices/` of the export; only the dubbed video
  leaves them out.
- New Export UI (the Voices list) isn't on the canvas; it uses the Include rows' layout and the editor's Mute button.
- UVR over Spleeter: slower (a third of the video's length against a twentieth), 4 dB cleaner speech.

Risks:
- The ONNX Runtime C API is called by position in its function table. The sherpa adapter's tests run the real model
  where it's downloaded; CI has no model, so a build that links on all three systems is all CI proves.
- MossFormer2 takes four times the length of each overlap on a 4-core CPU.
