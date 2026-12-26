# DUB-195: End recording is red while lines are missing

Jakub, 26 Dec: "End recording (before everything is recorded) should also be a red button I think? What do you think?"

- On Progress, End recording is red while any line has no take, the host's own or a player's, as Stop is (DUB-180). Once every line is recorded it's what the host does next, and is the bright button as before (DUB-152).
- In "End recording?" the End recording button is red too, with the sign of a question that loses something. If the last line comes in while it's open, it's the ordinary one.
- Alone, Finish in "Finish early?" is red the same way: it is only asked while lines are missing.
- Finish early in Record stays plain: with lines missing it only opens that question.

Tests: `tests/ui/playtest-18dec.test.tsx`, `tests/ui/clearer-screens.test.tsx`, `tests/ui/finish-early.test.tsx`.
