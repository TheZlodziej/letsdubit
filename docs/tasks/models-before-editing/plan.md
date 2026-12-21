# DUB-67 plan

- `client/ui/src/features/speech/ModelsNeeded.tsx`: asks `SpeechPort.model()`; ready shows its children, otherwise an
  `ed-busy` cover with the `SpeechModel` box (Download, progress, Stop, errors) that holds keys like Updating project.
- `EditorScreen` takes `speech` and wraps its `ProjectUpdate` in it, so the upgrade starts once the models are here.
- `App` passes `platform.speech` to the editor. No core or adapter change: the web app has no `speech`, so nothing waits.
