# Plan: DUB-56 mute single voices in the original

Summary: core plans what to cut from the voices and which overlaps to tell apart; the sherpa adapter does the two
splits and the voice prints on the ONNX Runtime it already links; FFmpeg mixes background, cut voices, takes and the
voices laid back in; Export lists characters with Mute.

| Module / file | Change |
| --- | --- |
| client/core/src/original.rs | new: `Speech` spans (text file), `span`, `alone`, `pick`, `split` (voices, background, 16 kHz voices, once), `patches` (each overlap split and picked) |
| client/core/src/export.rs | `plan(script, takes, who, speech, muted)`: ducks around speech spans, `silent`, `splits`; muted characters' takes left out |
| client/core/src/ports | `Separator` (new); `Speakers::print`; `Media::sound`, `speech_of`, `mix_split` |
| client/core/src/speech.rs | `find` saves the speech spans; `SPLIT` files download with the chosen model, `split_ready`; `ready` (finding lines) doesn't need them |
| client/core/src/project.rs | `Project::muted` |
| client/adapters/sherpa | `Separation`: UVR through sherpa-onnx's C functions, MossFormer2 through the ONNX Runtime C API (2 s windows, each matched to the one before); `Diarization::print` with the CAM++ model |
| client/adapters/ffmpeg | `sound`, `speech_of`, `mix_split` |
| client/adapters/project-folder | `muted` in `letsdubit.json`; a cut video drops `voices.wav`, `background.wav`, `voices16.wav`, `speech.txt` |
| client/desktop/src-tauri/src/export.rs | with the split files: `original::split`, `patches`, `mix_split`; without: as now with the new ducks. `export_info` gains `characters` and `split`; options gain `muted` (saved); an `export-step` event |
| client/ui ports, tauri adapter | `ExportInfo.characters`, `.split`; `ExportOptions.muted`; `run(..., onStep)` |
| client/ui/src/features/export | Voices list with Mute / Unmute (the editor's icon button); slider only without the split; step label |
| tools/export-mossformer2.py | makes `mossformer2_ss_16k.onnx` from the published weights (run once, by hand) |

Interfaces: Separator (new), Speakers, Media, ProjectStore (unchanged), ExportPort.
New dependencies: none. sherpa-onnx's library already holds source separation and ONNX Runtime 1.28.2.
New model files: `UVR_MDXNET_9482.onnx` (28 MB, sherpa-onnx's releases) and `mossformer2_ss_16k.onnx` (232 MB, a
`models` release of this repo; I need Jakub's OK to publish it there).
Commit order: 1. core (plan, original) 2. ffmpeg and project-folder 3. sherpa adapter and the export tool
4. desktop export 5. UI 6. model download.

Decisions made without asking:
- The original voices aren't stored as takes. A line with no kept take simply stays in the voices track, and only
  overlaps get a file laid back in. It sounds the same as one take per line and leaves Record and Progress alone.
- The split is made on the first Export, not when lines are found: finding lines stays as fast as it is, and works
  without the new files.
- The split files download with the chosen lines model (Settings shows what's left), not as a row of their own.
- Mute works without the split files too: the original is silent over that character's speech, music included.
- A muted character's recorded takes stay in the project and in `voices/` of the export; only the dubbed video
  leaves them out.
- New Export UI (the Voices list) isn't on the canvas; it uses the Include rows' layout and the editor's Mute button.
- UVR over Spleeter: slower (a third of the video's length against a twentieth), 4 dB cleaner speech.

Risks:
- The ONNX Runtime C API is called by position in its function table. The sherpa adapter's tests run the real model
  where it's downloaded; CI has no model, so a build that links on all three systems is all CI proves.
- MossFormer2 takes four times the length of each overlap on a 4-core CPU.
