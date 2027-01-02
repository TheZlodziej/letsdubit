# DUB-213: lost and shifted takes

Batch 1 of the bug hunt of 1 January. Jakub, 1 Jan: "All obvious bugs can be listed at once and ill accept them in batches"; 2 Jan: "Once you finish I can try in real game but you need to give me scenario". The only new thing on the screens is the message for S8.

## Lost takes

- **B1** Players hear of every project the host picks, however often it changes.
- **B2** A finished party game is exported as its own project, whatever the lobby has picked since.
- **B3** An export deleted in Library no longer counts: Back to lobby asks before the takes are lost.
- **B4** Update and restart waits while a project is being made or an export runs. With takes that aren't exported it asks "Close the app?" first.
- **B5** On a phone, a big button that just became another one takes no taps for 0.6 s, and a new screen or drawer none for 0.35 s.
- **B6** Back during a take in the browser stops and keeps the take, and Record stays. Reloading then asks first.
- **B7** When the host ends the game, or you leave Record, what you are saying is saved and kept. The player's app says its takes are sent only after that one.
- **B8** The phone's and the wide screens change places between takes only, and not while something is typed. Record and the join form keep what they have.

## Shifted takes

- **S2, S13, S17** Every take is recorded with Web Audio (`adapters/webaudio/tape.ts`). Time without sound stays silent. The recording goes back half a second before the line and goes on 150 ms after Stop. The browser's own recorder is only for where Web Audio can't.
- **S9** A recording says when it began by the page's clock. `features/record/timing.ts` learns where the video is from about a second of frames, so a take is placed where it was said.
- **S8** A video that stopped by itself ends the take, cut where the video stood: its clock stood for 1 s, or stood for 0.2 s and is still late 0.25 s after it went on. A clock that stood and caught up doesn't, because Safari's does that while the video plays (found on the MacBook, 2 Jan). Record then says "The video stopped, so your take ended there." (Jakub accepted the picture, 2 Jan).
- **S6, S7, S12, S16** What plays beside a video starts as much ahead as a sound comes late (70 ms at first, then as measured), is put right from 40 ms on, and waits while the video jumps or stands (`features/record/beside.ts`).
- **S10** A take that is being saved doesn't end the countdown of another line.
- **S14** Preview and Your takes play a take that was moved later to its end.
- **S5** The Linux app opens the microphone anew for each take: what an open one gives comes later and later.
- **S3** The mix is as long as the video, also when the video's sound is shorter.
- **S4** After a cut, takes move with their lines.
- **S18** A video whose first picture isn't at 0 is as long as it plays.

Not here: S1, S11, S15, and the message for S4.

## Tests

`tests/ui/lost-takes.test.tsx`, `tests/ui/shifted-takes.test.tsx`, `tests/contract/core_host.rs`, `core_player.rs` and `core_take.rs`, and inline in the ffmpeg adapter and `export.rs`.

In Chromium with clicks at known moments as the microphone, every click landed 19 ms after its place, for a line at 0:00 and one at 0:05. In Preview the take was within 11 ms of the video.

## Gameplay test

In the pull request. It covers what only a real game has: real and Bluetooth microphones, Safari, an iPhone, Windows and the Linux app.
