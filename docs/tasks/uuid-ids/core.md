# DUB-60 core

Core sentence: A host can open any project, old or new, so that every character and line in it has a UUID that the
core holds as its own id type.

## Acceptance criteria

AC1 Given a video with two voices, when Find lines finishes, then every character and every line has a different
version 4 UUID, made from the Random port.
AC2 Given an id written as a UUID, when it's read and written again, then the text is the same (lowercase, with dashes).
AC3 Given an older project whose script says `v1` and `l1`, when it's opened, then its characters and lines have UUIDs,
the line still points at its character, and opening it again gives the same UUIDs.
AC4 Given that project with a take recorded for `l1` and `v1` muted, when it's opened, then the take is listed under
the line's new UUID and its recording is found, and `v1`'s UUID is muted.
AC5 Given that project's `original/index.txt` naming `l1` and `v1`, when the original takes are read, then they point at
the new UUIDs and still count as made for the script.
AC6 Given a browser without `crypto.randomUUID`, when the line editor adds a line, then its id is a version 4 UUID.

## In scope

`Id` type in the core; Find lines making UUIDs; reading old ids into UUIDs; renaming old take files; the UI's fallback.

## Deferred to backlog

Rewriting every old file on open, rather than on its next save: reading gives the same UUIDs each time, so nothing
needs it.

## Modules touched (rough)

Core: `script`, `detect`, `speech`, `take`, `original`, `export`, `game`, `host`, `player`, `clip`, `project`. Adapters:
codec-json, project-folder. Desktop and wasm commands. UI `features/editor/script.ts`.
