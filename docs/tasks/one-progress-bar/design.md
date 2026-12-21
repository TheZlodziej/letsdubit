# DUB-65: One progress bar for video prep

Jakub, 21 Dec: "when processing a video I see a progress bar but it goes from 0 to 100 multiple times because of different stages of preparation. divide those stages with rough prediction of how much of the bar each part is going to take so we only go from 0 to 100 once."

## What changes

A new project's row on Projects shows one bar for all of its preparation. Each stage gets a share of the bar, roughly how long it takes on a typical video:

| Stage | Label under the name (unchanged) | Share |
|---|---|---|
| Download (only for a YouTube link) | Downloading from YouTube | 15 |
| Playback copy | Making playback copy | 10 |
| Sound | Reading the sound… | 3 |
| Words (Whisper) | Detecting voice lines… | 35 |
| Voices | Detecting characters… | 10 |
| Group | Assigning lines to characters… | 1 |
| Split (only with the voice split model) | Splitting voices from music… | 22 |
| Takes (only with the voice split model) | Saving each voice… | 4 |

Only the stages the project will run count, and their shares are scaled to fill the bar: a project from a file starts at the playback copy, one made with "skip finding lines" ends at it, and without the voice split model the bar ends with Assigning lines. So the bar goes from 0 to 100 once and never goes back. The label under the name still names the stage.

Cutting a ready project's video again (Cut video) is one stage and keeps its own 0 to 100 bar.

## Core

`client/core/src/prep.rs` (standard library only): `Stage`, `Prep::new(stages)` and `Prep::percent(stage, n) -> u8`, which maps a stage's own 0 to 100 into the whole bar. `Prep::import(download, find, split)` lists the stages a new project runs.

## Tests

Inline unit tests in `prep.rs`:
- a link project's bar starts at 0 in Download and ends at 100 at the end of Making lines;
- stepping through every stage's 0 to 100 never goes back;
- a file project starts its playback copy at 0, a skipped one ends at 100 at the end of the copy;
- without the split model, Assigning lines ends at 100;
- Words takes the largest share.

## Gameplay test

Import a YouTube link with lines found: the bar fills once, from 0 to 100, while the label goes Downloading, Making playback copy, then the Find lines and voice split steps.

## Plan

1. `prep.rs` with its tests (failing first).
2. `client/desktop/src-tauri/src/main.rs` `import_in_background`: build the `Prep` and pass every stage's percent through it.
