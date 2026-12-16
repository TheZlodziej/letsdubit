# Gameplay tests: Record a line

Host alone on the desktop app, a real mic, headphones unless the step says otherwise. All manual: they need a person speaking.

GP1 Dub a short clip alone (happy path)
Setup: a project of about 1 minute with 5 to 8 lines (e.g. "Three voices").
Steps: 1. Lobby, pick the project, Dub alone. 2. Record every line with R, listen with Space, keep with Enter. 3. Finish.
Expected: every line kept, "n of n kept", back in the Lobby. Pass: the whole clip done in under 10 minutes, and in Preview each take starts within 0.2 s of where it was said.

GP2 Redo, move and leave for later
Steps: 1. Record a line late on purpose. 2. Move it with , until it fits; Preview. 3. Retake another line twice. 4. Leave one line for later, then come back to it.
Expected: the moved take plays where moved; the third recording replaces the earlier two; the flagged line shows red until kept. Pass: no wrong take ever plays.

GP3 Screens match the canvas
Compare Record (ready, countdown, recording, recorded, mic blocked) with "P3 Record, dubbing alone" in dark and light, at 960×600 and full size, on Windows (macOS and Linux when CI builds exist). Pass: no layout, text or colour difference beyond the listed sheet changes.

GP4 Restart keeps the takes
Steps: keep 3 takes, move one, flag one; close the app; open it; Dub alone again.
Expected: same ticks, offset, flag and count. Pass: 3 of 3 takes play back unchanged.

GP5 Edit after recording
Steps: keep takes for two lines; in the editor move one line by 0.5 s and delete the other; save; Dub alone.
Expected: the moved line says "Times changed, record again"; the deleted line is gone with its take.

GP6 No mic
Steps: block the app's mic in Windows privacy settings (then unplug it, on a desktop PC); open Dub alone.
Expected: Record off, the footer says the mic is blocked or missing, Settings opens Settings. Pass: no recording starts with R.

GP7 Stop and edge timings
Steps: Esc during the countdown and during recording; record the first line when it starts before 0:03; record the last line near the video's end.
Expected: Esc keeps nothing; the early line counts down from what's left; the last line stops at the video's end and is kept normally.
