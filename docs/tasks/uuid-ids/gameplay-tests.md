# Gameplay test: DUB-60

An older project made before this change (its `script.json` says `"v1"`, `"l1"`), with a few recorded takes, one line
left for later and one character muted on Export.

1. Open the older project in the editor: every character and line is there with the same names, colours, times and
   text. Save: `script.json` now has UUIDs (`"3f2b…-…"`) for every id, and each line still points at its character.
2. Record: the recorded takes are still listed and play; the line left for later is still flagged. `takes/` holds the
   recordings under UUID names, and no `l1.wav` is left.
3. Export: the muted character is still muted; the dubbed video sounds as before.
4. New project with Find lines: `script.json` has UUIDs only, no `v1` or `l1`.
5. Host a party with that project: a player gets their clips and records a take; it arrives and counts as kept.
