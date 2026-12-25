# DUB-140: The end of an old line stays with its own character

After DUB-130, Regenerate, Voices in Jakub's Saul project left Clifford's last word "far" (1:16) in the video with Clifford dubbed.

## Why

A project without saved times gets them from its lines, less a second of room on each side, and from the turns of voice. The host had left Clifford's line 0.4 s of room, and the turns gave its last words to Saul, whose turn goes on over them. So Clifford's time ended before "far", and only Saul's next line had it.

## What changes

`original::with_missed_ends` brings a line's time out to the line's own end when all of this holds:

- its character's last turn stops more than 0.4 s before the line without its room does (`MISSED_MS`)
- the turn of whoever has the next line began before that and goes on past this line's end

The next line keeps its time, so both have the part, and the two voices are told apart as in any overlap.

On Jakub's 48 Saul lines this changes only Clifford's. No new buttons and no new texts.

Tried and taken back (2bd101e): bringing out every start and end that no turn reaches. It changed 11 of the 48 lines, and let Kevin be heard under "It's defamation!".

Limits: only projects without saved times that are regenerated from now on get this. One regenerated before keeps its times until its lines are found again.

Measured on that project against the version before (77bdee9), every character taken out in turn, by level and by speech recognition; nobody listened. No line's time changes but Clifford's. The sound differs in two places:

- **76.6 to 77.5 s**, the fix. With Clifford out "far" is gone, and "Utah, Texas" and "Some might call" are whole. With anyone but Clifford or Saul out that part is made of the two split voices, about 3 dB quieter.
- **38.98 to 40.98 s**, only on the Mac, not on Linux: Kevin's and Clifford's voices (lines 7 and 9) aren't told apart there any more. Probably Clifford's voice print changes with the longer line 19; that isn't confirmed. With Clifford out, Clifford's "It's libel." is no longer heard, which is better. The others are mostly 3 to 14 dB quieter there, and 29 and 41 dB at 39.6 to 39.8 s. "None of that is true" and "It's defamation!" are still recognised; Kevin's "My father" is written as "A father".

Tests: `tests/contract/core_original.rs`.
