# DUB-104: One dialog at a time in the lines editor

Jakub, 23 Dec: "saving video with deleted part makes dialogs one on top of another which is weird".

## Why

A Save with changed lines and a deleted part saves the lines first, which starts making the voices again, and then cuts the video. "Making the voices" and "Making the video without the cut parts" were two separate covers, so both showed at once, one on top of the other. The same happened when the voices of an earlier Save were still being made. A question (Delete this part of the video?) could also have "Making the voices" come up under it, which then took its keys.

## What happens

- Only one dialog shows at a time in the lines editor.
- A Save with changed lines and a deleted part cuts the video first, then makes the voices once, from the shorter video (Jakub, 24 Dec: "make sure that the cut is applied first (so the other one has shorter video to process)"). If the cut fails, the voices are still made, for the saved lines.
- Voices already being made when the cut starts are finished first, as the cut waits for them: "Making the voices" shows, then "Making the video without the cut parts".
- While a question is open, only the question shows, and it takes its own keys. "Making the voices" shows once it's answered.

## Where

`MakingVoices` shows its children (the cut's progress) when no voices are being made, and nothing of its own while `asking`. `saveScript` is told when a cut comes next (`thenCut`), so `project_script_save` leaves the voices to `project_recut`.

Tests: `tests/ui/one-dialog.test.tsx`.
