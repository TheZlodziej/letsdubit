# DUB-153: Stop ends the models' work, and quitting is safe while one runs

Found by the Mac test of DUB-149, with the real models:

1. After Stop the row said Stopped in 0.2 s, but the model went on at about 200% CPU, for 24 s with a 4 minute video.
2. Quitting then crashed the app once in 4 tries, with an uncaught exception of ONNX Runtime in a model's thread.
3. Regenerate voices had no Stop in its row.

## Cause

Telling the voices apart (sherpa-onnx's speaker diarization) is one call that can't be stopped: it ignores what its progress callback answers. So the app stopped waiting for it and left it running in a thread. When the app quits, the system takes ONNX Runtime down while that thread still uses it, and the thread throws. Tried on Linux with the real models: 200% CPU after every Stop, and ONNX Runtime's errors at the exit in 8 of 12 runs. A model nobody stopped would be taken down the same way, so that needs the same fix.

## Now

The models run in a process of their own: the app started once more with `--speech-models <folder>`, which opens no window and answers one question at a time. `client/adapters/model-process` is both sides of it, behind the ports the app already had (`SpeechToText`, `Speakers`, `Separator`).

- Stop ends that process and waits until it's gone, so nothing of it is left when something new starts.
- It ends by itself when the app is gone, also after a crash. It leaves without taking the models down.
- The app has no model of its own, so there's nothing to crash when it quits. A model that crashes is an error in the row, and the app stays open.
- One process serves one piece of work and keeps the models it loaded until that ends.

Telling the voices apart in an older project (`original::hear`) didn't listen to Stop at all; now it does. So does work that waits for another project's voices.

A project whose voices are made again has the same Stop in its row and menu as other work. Stopped, it's ready with its voices out of date.

## Tests

Inline in `client/adapters/model-process` (Stop, the app gone, a crash, everything said comes back the same) and `client/desktop/src-tauri/src/models.rs` (no model is loaded in the app), `tests/contract/core_original.rs`, `tests/ui/new-project-and-projects.test.tsx`.
