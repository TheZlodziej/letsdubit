# DUB-86: The models unpack on any PC

Jakub, 22 Dec: "When someone else tried to download the models: The download stopped: can't unpack ...
sherpa-onnx-pyannote-segmentation-3-0.tar.bz2.part: tar.exe: Error opening archive: Can't initialize filter; unable to
run program "bzip2 -d"."

## Why it happened

One model file comes as a `.tar.bz2`, and the app unpacked it with the system's `tar`. The `tar.exe` on that PC can't
read bzip2 itself: it looks for a `bzip2` program, which Windows doesn't have.

## What changes

The app unpacks the archive itself, so nothing on the PC matters. Nothing changes on screen, and the download stays the
same file.

## How

Only `client/adapters/http-download` changes: `unpack` reads the archive with the `bzip2` and `tar` crates (both already
in `Cargo.lock`) instead of starting `tar`. The `Downloader` port keeps its shape; its comment now says `.tar.bz2`, the
only kind of archive there is.

## Tests

In `client/adapters/http-download/src/lib.rs`:

- an archive unpacks with no `tar` or `bzip2` program to be found (fails without the fix);
- a missing or broken archive is an error that names the file.

## Gameplay test

On a PC where the download stopped with this error: press Download. Every model downloads and New project can be used.
