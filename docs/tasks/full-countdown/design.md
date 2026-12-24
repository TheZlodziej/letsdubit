# DUB-100: The countdown is always 3 seconds

Jakub, 23 Dec: "When the line starts without anything before it make sure the 3s countdown is still happening. Right now if there is no video to play before that it will immediately start it"

## What happens

- Record and Retake always count 3, 2, 1 over 3 seconds, wherever the line starts.
- With less than 3 seconds of video before the line, the first frame stands still for the missing time while the count runs. Then the video plays up to the line. A line at 0:00 gets 3 seconds of still picture; one at 0:01 gets 2 seconds still and 1 second playing.
- The same goes for players in a party. Their clips start at most 2 seconds before the line, so every line there counted from 2 at best; now the clip's first frame stands for the first second.
- Stop (Esc) during the still part cancels, as in the rest of the countdown.
- Preview has no countdown and starts at once, as before.

This replaces DUB-11's "the pre-roll starts at 0:00 and the countdown is shorter".

## Where

`features/record/cue.ts` counts from 3 seconds before the line, even when that is before the video's start. `RecordScreen.tsx` holds the video for the missing time. A timer ends the hold, not the drawn frames, so it also ends in a hidden page (DUB-92).
