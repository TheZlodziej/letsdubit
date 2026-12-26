# DUB-174: An export's progress in the big area, Stop in Export's place

Jakub, 26 Dec, on the test app: "while cancelling the export is nice, i dont like the fact that the button grows (because the percentage grows). Resize it so the button sizes dont change. Also I'd rather show the progress on the big screen and replace the generate button with the stop generation one. Keep them the same size."

- While it exports, the big area on Result says what it does, with a bar and the percentage, also when the last video was there. That video isn't open meanwhile, as its file may be replaced.
- **Stop** is where Export was, at the same size. After Stop is pressed the big area says "Stopping…". A double-click on Export doesn't press Stop.
- The button is the primary one until a first export is done, also as Stop, and after an export that was stopped or failed (Jakub, 26 Dec: "when you cancel the export (initial one) the button should still be primary color. It should only switch after the firt export completes").
- Done, stopped or failed, both go back: the new video, the last one, or "Press Export to make the dubbed video."

Tests: `tests/ui/missing-buttons.test.tsx`, `tests/ui/export-fixes.test.tsx`.
