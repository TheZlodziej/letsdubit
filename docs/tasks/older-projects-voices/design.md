# DUB-130: Regenerate voices in older projects

DUB-127 made original voices whole, and older projects get that with Regenerate, Voices. It did nothing for Jakub's Saul project: a project from before the lines' spoken times were saved has no `speech.txt`, and Find lines, which makes one, replaces the lines, characters and names.

## What happens

- Regenerate, Voices finds where each line is spoken in such a project too. Lines, characters and names stay as they are.
- A few words said over someone's long line keep their own speaker (Saul: "None of that is true.").
- Two voices that both sound like the same line are told apart when one clearly is that line's (Saul at 1:14: with Kevin dubbed, Kevin's "No, no, no" took about 0.7 s of Saul with it).

No new buttons and no new texts.

## How

- `original::guessed`: Find lines gives a line up to a second of room on each side, so the line without it, out to its character's turns of voice, is where it's spoken. A line with no turn of its character has no span and is taken whole, as before.
- `original::hear` runs this when there are no saved spans. It always makes `speech.wav` again: an old project can hold one from before its video was cut.
- `original::whose`: a turn is the character's who says most in it, counted by how much of all they say is in that voice.
- `original::settled`: when both characters of an overlap seem to be the same of the two voices, it goes to the one it is like (`SAME_VOICE`), if it isn't like the other one. Where a voice is like both, as when a third person talks too, nothing is settled.

Limits: the times are found from voices alone, so a line that Find lines would start at a word may start up to a second earlier. Two voices that are alike, or a character heard only for a word or two, may still not be told apart: the part spoken at once is then left out with the dubbed line, so the dubbed voice never comes back.

Checked: the app quiets the original under a recorded line whatever the take's level (Jakub, 25 Dec). It goes by the line having a take, not by how loud it is. A video with takes at a mean of -58 dB, exported from the running app, had the original 40 dB down or more there.

Tests: `tests/contract/core_original.rs`, `client/core/src/original.rs`.
