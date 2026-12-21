# DUB-64: Takes as loud as the voice they replace; long lines end at a full sentence

Jakub, 21 Dec: "make the recording loudness match the original audio loudness" and "if you split line because of length limit, end full sentence... (do not split sentence in the middle because of the limit)".

## Takes as loud as the original voice

- When a take is saved (the host's own, or one a player sent), it is turned up or down to the loudness of the line's original voice. The saved file is the matched one, so the Record screen, the editor and Export all play it at that level.
- The original voice is the line's own original take once the project's voices are split (DUB-56), and before that the video's sound where the line is spoken (`speech.wav`, made when the lines were found).
- Loudness is measured on the speech only: the RMS of 50 ms steps, leaving out steps 20 dB under the loud part (the 95th percentile step), so the silence before and after the words, and the pauses between them, don't count.
- A take is turned up or down 20 dB at most, so a silent take isn't blown up into hiss, and never past 0.97 at its loudest sample, so it never clips.
- A project with nothing to go by (lines typed in, never found) keeps the takes as recorded.
- Cutting the video drops `speech.wav` with the rest of what was made from the sound, so lines found again and loudness come from the cut video.

## Long lines end at a full sentence

- A character's line still ends after a 3 s pause. When it would run past 20 s, it ends after its last full sentence (a word ending in `.`, `!`, `?` or `…`), and the unfinished sentence starts the next line.
- A sentence is never cut in the middle: a line with no sentence end yet runs on past 20 s until the sentence ends or there is a pause.

Tests: `client/core/src/level.rs`, `client/core/src/wav.rs`, `client/core/src/detect.rs` (inline), `tests/contract/core_take.rs`, `tests/contract/core_original.rs`.

Gameplay test: record a line quietly in a project whose lines were found: the take plays back about as loud as the original voice. Find lines in a video with someone talking for over 20 s without a pause: every line ends with a full sentence.
