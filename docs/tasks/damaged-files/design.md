# DUB-145: damaged files, and changing the folders safely

Nine findings from the test rounds (141 to 145, 147, 99, 159, 101, 102), agreed with Jakub on 25 Dec. A power cut, a full disk or another program can leave a file half written; the app must still start, and must not hide what is on the disk.

## Damaged files

- Settings (`profile.json`): the app starts as if new, with the setup.
- A project (`letsdubit.json`): it stays in Projects. What can still be read is kept; the rest comes from its folder: the length from the video. A name that is lost becomes "Recovered project". A project whose video can't play is Unfinished.
- The Library's list (`videos.json`): made again from the videos in the Library folder, keeping what can still be read.
- A speech model: checked before it is used, once each time the app runs. A damaged one is deleted, "A model was damaged. Download it in Settings." says so, and Settings offers the download. This is a size check, then a SHA-256 of the file: a model that loads wrong closes the app from inside its library, so it can't be tried.
- The Local parties certificate or key: made again. Browsers ask once more to trust it.
- A line's clip: made in another file and renamed once it is complete. One that an older version left broken is found by its boxes not adding up to the file's size, and made again.
- Files the app writes are flushed to the disk before they replace the old one.

## An error while drawing

"Something went wrong" with Reload, in place of a blank window.

## The folders

- "Move your projects too?" highlights Move projects, and "Move your dubbed videos too?" the same.
- While a game or a lobby uses the Projects folder, neither Change nor a move does anything: "End all games and lobbies first".
- A game no screen leads to any more (its party ended, or the window was reloaded) is ended, so it can't hold the folder.
- In the setup, a folder picked is used on Finish. Cancel, or closing the app, leaves both folders alone. If one can't change, the setup stays open and says why.
- Closing the setup is still a cancel: what was typed is lost (Jakub, 25 Dec).

## Limits

A Library video's own name, or one saved outside the Library folder, comes back only if it can still be read in the damaged list.

Tests: `tests/ui/damaged-files.test.tsx`, `tests/contract/core_project.rs`, `tests/contract/core_speech.rs`, and inline tests in the crates.
