# DUB-99: Testing the microphone

Jakub, 23 Dec: "I like self hear option but the record and playback is confusing. Play back button does not need label. It should play in loop unless you click pause. The [time] sometimes does not fit (we could get rid of it completely if you used a different button). Record again should be a refresh/revert icon and thats it. Hear myself should automatically pause playback if there was playback and vice versa". Drawn first, liked the same day: "Test mic: every state" on the [canvas](https://claude.ai/artifact/3MHxUpQMEGN2LZyW3L66qd#artboard-MicTest).

## What happens

- **Test mic** records up to 10 seconds. The button turns into Stop and fills up over the 10 seconds; there is no time beside it.
- **Stop**, or the 10 seconds passing, plays the recording at once, over and over, until it's paused.
- **Play back / Pause** is one icon button. Its fill shows how far the recording is. Play goes on from where it was paused.
- **Record again** is only the round arrow (this replaces the microphone with words of DUB-87). Beside it there is no longer a Play back in words, and a playing recording shows Pause.
- **Hear myself** and the playback never sound together: turning it on pauses the playback, playing turns it off. Starting a recording turns it off, as before.
- Icon buttons say their name on hover and to screen readers.

The same everywhere a microphone is picked and tested: the lobbies, Settings, setup and Join a party.

## Where

- `MicClip` (ports): `play()` loops from where it was paused, `pause()`, and `position()`, 0 to 1. It replaces a `play` that ended by itself.
- `features/player/TestMic.tsx`. The first button stays the same element through every state, so the keyboard's focus stays on it.
- A recording with no sound in it (the microphone went away) goes back to Test mic. One the browser refuses to start stays paused.
- Leaving the screen while the recording is still being read plays nothing.
