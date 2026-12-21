# Plan: DUB-57 hear and see the split voices in the editor

Summary: the desktop lists each line's original take with its wave; the timeline draws it inside the line's block; a
headphones button per lane plays one character's takes alone through a new SoundPort, in time with the video.

| Module / file | Change |
| --- | --- |
| client/core/src/original.rs | `wave(take)` |
| client/desktop/src-tauri/src/main.rs | `project_originals`; `queue_voices` callers pass the app |
| client/desktop/src-tauri/src/export.rs | `queue_voices(app, …)` sends `voices` when done |
| client/ui/src/ports | `OriginalVoice`, `ProjectsPort.originals`, `.onOriginals`, `SoundPort`, `Platform.sound` |
| client/ui/src/adapters/tauri | `originals`, `onOriginals`, `sound` from the Web Audio adapter |
| client/ui/src/adapters/webaudio (new) | `webAudioSound()`: decodes each file once, starts each clip at its time, one gain for the volume |
| client/ui/src/features/editor/Timeline.tsx | `voices` per line drawn in the block (`VoiceWave`, using `waveBars`); headphones button in the lane label |
| client/ui/src/features/projects/EditorScreen.tsx | loads the takes (again on `onOriginals`), `heard` character, mutes the video and keeps the sound in step on play, pause, seek and volume; status line; Characters table mark |
| client/ui/src/components/Icon.tsx | `headphones` from the brand set |
| tests/ui/fakes/platform.ts | `originals`, `onOriginals`, `FakeSound` |

Interfaces: ProjectsPort (two optional methods), SoundPort (new).
New dependencies: none (Web Audio is the browser's).
Commit order: 1. core wave 2. desktop 3. ports and adapters 4. timeline and editor.

Decisions made without asking:
- Hearing a character alone leaves out the music too; muting characters stays on Export only.
- The headphones button is the lane label's icon button, as Actions (…) is; it isn't on the canvas.
- A take is drawn where it was cut from, clipped to its block, until the next Save remakes it.
- Seeking past a cut part replays from after it (the video's own seek does it).
