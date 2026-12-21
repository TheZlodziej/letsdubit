# DUB-57 core

- `original::wave(take) -> io::Result<Vec<u8>>`: an original take's loudness, `project::WAVEFORM_PER_SECOND` bytes a
  second (its channels mixed down), as `wav::peaks` gives for the whole sound.
- Nothing else changes in core: `original::takes(store, id)` already lists each take (line, from, to, character, file).

Desktop (`client/desktop`):

- `project_originals(id)`: every original take with its file path and `original::wave`; empty when the project has
  none.
- `export::queue_voices` gets the `AppHandle` and sends `voices` (the project id) when the takes are made again.

UI ports (`client/ui/src/ports`):

- `OriginalVoice { line, character, fromMs, toMs, url, wave }`.
- `ProjectsPort.originals?(id): Promise<OriginalVoice[]>` and `ProjectsPort.onOriginals?(id, listener): () => void`.
- `SoundPort` (new, `Platform.sound`): `play(clips: { url, fromMs }[], atMs, volume)` plays each clip at its place on
  the video's clock, starting from `atMs` now, in place of what played before; `stop()`. Adapter:
  `client/ui/src/adapters/webaudio` (Web Audio: each file decoded once), picked in `tauriPlatform`.
