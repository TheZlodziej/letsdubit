# DUB-128: Take start in Preview, and Original with only your character

Jakub, 25 Dec, two things about Record:

1. "when i change start of my take it does't do anything". While Preview played, Take start changed its number and moved the waveform, but the sound went on from where it was until the next Preview. The take now moves at once, also when it's moved to later than the playhead: it's silent until it gets there.
   A second case of the same: a take at the very start of the video, moved earlier, was heard earlier in Preview but not in the dubbed video, where it still began at 0 with all of its sound. The part before the video's start is now left out there too, for the host and for players.
2. "The original waveform should be only of the character so you know when to start (or maybe a toggle to switch between all and just the character)". Original shows only the character you record. The button beside its name, "Show only Vela's voice", switches to everyone and back. It changes only the waveform, not what you hear.

## How

- The waveform comes from the lines' original takes, which the project has once its voices are made (DUB-56). All of the character's lines in view are drawn, so an earlier line of theirs in the countdown shows too.
- Without them (no voice split files, or a line added or given to someone else since the voices were made) Original shows everyone, as before, and the button is off and can't be pressed.
- Players in a party have only their clips. The host now sends the character's loudness with each clip (`voice` in the clip's message, 50 numbers a second). An older app leaves it out or skips it, so both still work together; that player sees everyone.

Tests: `tests/ui/take-start-and-voice-wave.test.tsx`, `tests/contract/core_original.rs`, `core_host.rs`, `core_player.rs`, `client/core/src/export.rs`, `client/adapters/ffmpeg/src/lib.rs`, `client/adapters/codec-json/src/lib.rs`, `client/adapters/project-folder/src/clips.rs`, `client/wasm/src/lib.rs`.
