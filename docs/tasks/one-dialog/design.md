# DUB-104: One dialog at a time in the lines editor

Jakub, 23 Dec: "saving video with deleted part makes dialogs one on top of another which is weird".

## Why

A Save with changed lines and a deleted part saves the lines first, which starts making the voices again, and then cuts the video. "Making the voices" and "Making the video without the cut parts" were two separate covers, so both showed at once, one on top of the other. The same happened when the voices of an earlier Save were still being made. A question (Delete this part of the video?) could also have "Making the voices" come up under it, which then took its keys.

## What happens

- Only one dialog shows at a time in the lines editor.
- While the voices are made, "Making the voices" shows: the cut waits for them. Then "Making the video without the cut parts" shows, then "Making the voices" again for the new video.
- While a question is open, only the question shows, and it takes its own keys. "Making the voices" shows once it's answered.

## Where

`MakingVoices` shows its children (the cut's progress) when no voices are being made, and nothing of its own while `asking`.

Tests: `tests/ui/one-dialog.test.tsx`.
