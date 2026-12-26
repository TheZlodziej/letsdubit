# DUB-185: Retake clears the take first, and moving it plays the preview again

Jakub, 26 Dec:

- "pressing retake should first erase current take so you can hear clear preview and then force you to press play again. you can change the color of record button to back primary if someone presses retake."
- "when changing begininning position while previewing you can play the preview again"
- "when previewing video you should not be able to check match loudness checkbox"

## What you see

- **Retake** (R) takes the line's take away and starts nothing. The line is To do again: Your take says Not recorded, Preview plays the line without a take, and the main button is Record, in the character's colour. Recording starts when Record (R) is pressed.
- The take isn't lost: it goes under **Previous takes**, so a Retake by accident is put right from Takes. The menu opens with only Previous takes while the line has no current one.
- Holding R doesn't go on from Retake to Record.
- **Move take start** during a Preview plays the Preview again from its beginning, with the take in its new place. This replaces playing on from the same spot (DUB-128). A previous take in Preview plays on: it isn't the one that's moved.
- **Match original volume** is off during a Preview, as it is while recording.

## Rules

- A cleared line has no take: it counts in "left", Finish early asks about it, and it keeps the original voice in the export. Left for later goes too.
- Still 5 previous takes at most, and the one just cleared is never the one that goes (DUB-93).
- For the host in a party, the cleared line no longer counts as done in Progress.
- A player's take the host already has stays there until a new one is kept. No party message changes.
- `clear_take` in `client/core/src/take.rs` has the rules for the host and Singleplayer; `partyTakes.ts` has the same for a player.

Tests: `tests/contract/core_take.rs`, `tests/ui/retake-preview.test.tsx`, `tests/ui/take-start-and-voice-wave.test.tsx`.
