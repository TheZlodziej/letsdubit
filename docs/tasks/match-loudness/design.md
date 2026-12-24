# DUB-64: Takes as loud as the voice they replace; long lines end at a full sentence

Jakub, 21 Dec: "make the recording loudness match the original audio loudness" and "if you split line because of length limit, end full sentence... (do not split sentence in the middle because of the limit)".

## Takes as loud as the original voice

- When a take is saved (the host's own, or one a player sent), it is turned up or down to the loudness of the line's original voice. The saved file is the matched one, so the Record screen, the editor and Export all play it at that level.
- The original voice is the line's own original take once the project's voices are split (DUB-56), and before that the video's sound where the line is spoken (`speech.wav`, made when the lines were found).
- Loudness is measured on the speech only: the RMS of 50 ms steps, leaving out steps 20 dB under the loud part (the 95th percentile step), so the silence before and after the words, and the pauses between them, don't count.
- A take is turned up or down 20 dB at most, so a silent take isn't blown up into hiss, and never past 0.97 at its loudest sample, so it never clips.
- A project with nothing to go by (lines typed in, never found) keeps the takes as recorded.
- Cutting the video drops `speech.wav` with the rest of what was made from the sound, so lines found again and loudness come from the cut video.

## Normalize loudness is a choice (Jakub, 21 Dec 16:11)

"Make this an option when recording a line next to Take start (add a split in the middle and make Normalize loudness checkbox)".

- The Record screen has a Normalize loudness checkbox after Take start, with a divider between them. It is on at first.
- Before a take, it says what the next take gets, and stays as you left it for the lines after.
- With a take, it shows that take's own setting. Turning it on or off makes the take again from the recording as it was made (kept in `takes/raw/`), so off is always the voice as recorded. The take's sound and waveform reload.
- On with nothing to go by leaves the take as recorded. The box stays on, and a missing sound is made from the video (DUB-97).
- A player's choice goes to the host with the take (`normalize` in the take message; older players' takes are normalized, as before). Changing it after keeping sends the take again on the next keep, as moving it does. The player hears their take as recorded: only the host has the original voice to match.
- Takes from before have no recording as made: turning Normalize loudness on or off uses the one there is.

## Long lines end at a full sentence

- A character's line still ends after a pause (1 s since DUB-101, 3 s before). When it would run past 20 s, it ends after its last full sentence (a word ending in `.`, `!`, `?` or `…`), and the unfinished sentence starts the next line.
- A sentence is never cut in the middle: a line with no sentence end yet runs on past 20 s until the sentence ends or there is a pause.

Tests: `tests/ui/record-line.test.tsx`, `tests/ui/takes.test.tsx`, `tests/contract/core_host.rs`, `tests/contract/core_player.rs`, codec-json, project-folder, `client/core/src/level.rs`, `client/core/src/wav.rs`, `client/core/src/detect.rs` (inline), `tests/contract/core_take.rs`, `tests/contract/core_original.rs`.

Gameplay test: record a line quietly in a project whose lines were found: the take plays back about as loud as the original voice. Find lines in a video with someone talking for over 20 s without a pause: every line ends with a full sentence.
