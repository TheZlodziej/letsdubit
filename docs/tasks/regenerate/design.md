# DUB-102: Regenerate voices and lines when you ask

Jakub, 23 Dec: "when saving let the user decide if he wants to regenerate the voices now too. This is very annoying when we do save and the voices regenerate automatically and it takes long. [...] mark a video that needs voice regeneration (display it in the list and do not allow usage of that kind of project) and then whenever you edit or try to exit edition of that project a popup will show up asking you to regenerate voice lines (if that is needed). There should also be a button in the lines editor for that (if it is needed!). You should also be able to do it from the list by clicking right click and regenerate voice lines." And: "regenerate automatic lines and voices too (right click > regenerate > all/people and lines/voices)".

The menu is read as three choices: All, Characters and lines (the app's word for people is characters), and Voices. Characters and lines are found together from the whole video, so there is no choice of one person.

## When a project's voices are out of date

A ready project with lines whose voices aren't split, or whose original takes don't match its lines (a line was moved, added, removed or given to someone else, or a part of the video was cut). It is worked out from the project's files each time, not stored, so it is also right for projects made before this. A changed text, name or colour doesn't matter. A project without lines needs no voices.

Nothing makes voices again by itself any more. Only a new project still gets them with its lines.

## What you see

- **Projects**: the row says "Voices out of date: regenerate them" in amber. Host party and Export project are off for it, as they are only for a project that can be played (Jakub, 24 Dec). Edit, Rename and Delete work.
- **While the lines or voices are made** (Jakub, 24 Dec: "block edit when its regenerating lines/voices"): Edit, Rename, Host party, Regenerate with its submenu, Export project and Delete are off or gone, and an open menu follows. Back and notifications don't open the editor on a project whose lines are being found. The commands refuse too.
- **Lobby**: the project is in the list, but can't be picked. If it's picked already, Start recording is off and the status bar says why.
- **Right-click, Regenerate** on a ready project:
  - *All*: finds the characters and lines again, then makes the voices.
  - *Characters and lines*: only finds them again. The voices are then out of date.
  - *Voices*: makes what's missing. If they're up to date, makes them all again from the video.
  - All, and Characters and lines, ask first, as they replace the lines and your changes to them. Stopped or failed, the project stays as it was.
- **Lines editor**: a popup, "Regenerate the voices?", when a project with voices out of date is opened. Nothing asks after a Save or a cut, or when you leave the editor (Jakub, 24 Dec: "it should only pop up when you open the project and in a list. Do not show that popup when leaving the edition because it's very annoying"): the bottom bar and the list say it instead.
- **Opened while the voices are being made** (Jakub, 24 Dec): the editor shows the progress bar at once and nothing can be edited until they're done. It doesn't ask. The list shows how far they are at once too.
- **Lines editor, bottom bar**: Regenerate voices, only while they're out of date. It's off while there are changes to save.

## Rules

- Finding lines again is refused while the project is in an open lobby or a game: the takes belong to the old lines.
- Finding lines again asks for the number of characters and the language, starting with what the project was made with (DUB-135).
- Regenerating needs the speech models. Without them it says so.

## How it's made

- `core::original`: `voices_made` (the rule above) and `forget_voices`. `core::speech::find_again` saves the new lines only once all of them are found.
- Commands `project_needs_voices`, `project_regenerate_voices` and `project_regenerate_lines` replace `project_make_voices`. Project rows carry `needsVoices`.
- `useVoicing` in the UI follows the progress of one project's voices.

Tests: `tests/contract/core_original.rs`, `tests/contract/core_speech.rs`, `tests/ui/regenerate.test.tsx`.
