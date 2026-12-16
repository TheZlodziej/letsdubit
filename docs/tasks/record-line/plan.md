# Plan: Record a line

Summary: takes live in the core (state per line, WAV writing) behind a new TakeStore port, saved by the project-folder adapter; the desktop exposes them as Tauri commands; the UI gets a Record screen driven by video time, with cue math in its own module, and the Lobby's Dub alone opens it.

| Module / file | Change |
| --- | --- |
| client/core/src/take.rs | `Take`, `Takes`, `LineState`, `LineTake`; `line_takes` (time order, moved, drops deleted), `save_take`, `keep_take`, `move_take` (±2 s), `leave_for_later` |
| client/core/src/ports | `TakeStore` |
| client/core/src/wav.rs | `encode_mono16` |
| client/adapters/project-folder | `TakeStore`: `takes.json` (version 1, atomic write), `takes/<line>.wav`, line ids checked |
| client/desktop/src-tauri | commands `takes_list`, `take_save` (samples as bytes), `take_keep`, `take_move`, `take_later`; take audio served like the video |
| client/ui/src/ports | `TakesPort`, `LineTake`, `TakeState`, `Recording`, `MicPort.stopTake`, `Platform.takes` |
| client/ui/src/adapters/browser | `stopTake`: decode the MediaRecorder blob with Web Audio into mono samples |
| client/ui/src/adapters/tauri | `TakesPort` over the commands |
| client/ui/src/features/record | `cue.ts` (pre-roll, countdown, stop, first and next line); `RecordScreen.tsx` (P3: list, stage with countdown and REC, tracks, Take start, footer, keys R L Space Enter Esc , .) |
| client/ui/src/features/lobby, App.tsx | Dub alone on with lines (else "Find or add lines first"), opens Record; Finish and Settings links back |
| client/desktop (composition root) | passes `takes` and the mic to the platform |

Interfaces: TakeStore (core), TakesPort (UI), MicPort.stopTake (changed).
Project files: `takes.json` `{version, takes:[{line,startMs,lengthMs,offsetMs,kept,lineStartMs,lineEndMs}], later:[...]}`, `takes/<line>.wav` (16-bit mono, the mic's rate).
Network messages: none.
New dependencies: none.
UI: only components and tokens on the canvas (P3 Record, now with `alone` and a mic-blocked state).
Commit order: 1. core + adapter 2. desktop commands + tauri adapter 3. browser mic 4. Record screen + lobby.
Deviations:
- A take that can't be saved: the footer shows why and the screen goes back to Ready (Retake tries again); the design said Next line would retry.
- Your take is drawn as a block from where it was recorded to the stop, not as its waveform (S3, backlog).
- The Lobby still says "✕ No characters" before "✕ No lines"; with players it says recording with players isn't built yet.
- Two test fixes in their own commits: a minus sign garbled on save, and the lobby test now gives the app takes and a mic.
