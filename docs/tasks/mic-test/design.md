# DUB-99: Testing the microphone

Jakub, 23 Dec: "I like self hear option but the record and playback is confusing. Play back button does not need label. It should play in loop unless you click pause. The [time] sometimes does not fit (we could get rid of it completely if you used a different button). Record again should be a refresh/revert icon and thats it. Hear myself should automatically pause playback if there was playback and vice versa". Drawn first, liked the same day: "Testing the microphone: every state" on the [canvas](https://claude.ai/artifact/3MHxUpQMEGN2LZyW3L66qd#artboard-MicTest).

The same evening, after trying it: "(record) - (hear myself), then if you record (stop) - (hear myself), then after you stop (play/pause) (reset) - (hear myself). If you press reset you go to the record button again and you have to press it. It plays only once. Make sure only clickable buttons are available." This replaces the loop, and Record again.

## What happens

- **Record** records up to 10 seconds. It turns into **Stop**, which fills up over the 10 seconds; there is no time beside it.
- After Stop, or the 10 seconds: **Play**, in the same button, and **Reset**, an icon button beside it. Nothing plays until Play is pressed.
- **Play** plays once and turns into **Pause** meanwhile. Its fill shows how far the recording is. After Pause it goes on from the same place, after the end from the start.
- **Reset** drops the recording and shows Record again, without recording.
- **Hear myself** and the playback never sound together: turning it on pauses the playback, playing turns it off. Starting a recording turns it off too.
- Record, Stop, Play and Pause are one button that says so in words and keeps one width ("You can also just say Play Pause ... nice if that button stayed the same width", 18:28).
- Only buttons that can be pressed are shown; none is ever greyed out. Reset says its name on hover and to screen readers.

The same everywhere a microphone is picked and tested: the lobbies, Settings, setup and Join a party.

## Where

- `MicClip` (ports): `play(onEnd)` plays once, from where it was paused, `pause()`, and `position()`, 0 to 1.
- `features/player/TestMic.tsx`. The first button stays the same element through every state, so the keyboard's focus stays on it.
- A recording with no sound in it (the microphone went away) goes back to Record. One the browser refuses to start stays paused.
- Leaving the screen stops the playback.
