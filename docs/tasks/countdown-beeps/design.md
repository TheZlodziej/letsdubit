# DUB-143: beeps in the countdown

Jakub, 25 Dec: "there should be beeping sound when the countdown is happening (beep on every number like beep (3) - beep (2) - beep (1) - .."

- One short beep as each number appears: 3, 2, 1. Nothing when the recording starts.
- In Record everywhere: alone, as a party's host and as a player, in the app and in the browser.
- A beep is 0.1 s long, all three the same. The last one is over 0.9 s before the take starts, so without headphones it isn't in the take.
- It is at a quarter of full volume: heard over the video, which may already play, without being loud.
- Stop, Esc, picking another line and leaving Record silence it.
- Browsers only allow sound after a press, so the sound is turned on by the press on Record itself, before the 3.

The beep is a new port, `BeepPort`, with a Web Audio adapter that makes the tone itself: no sound file. A beep that couldn't sound on time is dropped when the next one or the take comes, so a late one never ends up in a take.

Tests: `tests/ui/countdown-beeps.test.tsx`.
