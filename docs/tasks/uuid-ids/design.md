# DUB-60: Character and line ids are UUIDs

Who: host (nobody sees an id; this is about how projects are kept)

Jakub, 20 Dec 19:32: "ids should be int or uuids/guuids. No need to make them strings...". He picked "UUIDs, as a new
task" (20 Dec).

Problem: Find lines names characters `v1`, `v2` and lines `l1`, `l2`, while the line editor makes UUIDs, so one project
mixes two kinds of id. The core keeps both as any text (`String`), so nothing stops an id from being a name, an empty
string or a typo.

## Flows

1. **Find lines** gives every character and every line a fresh random UUID, like the line editor does.
2. **The core** keeps character and line ids as its own id type (16 bytes), not as text. Text appears only where an
   id is written down: the project's files, the messages to players, and what the UI gets. The UI keeps ids as strings.
3. **Opening an older project** whose ids are `v1`, `l1` or anything else that isn't a UUID: each such id becomes a
   fixed UUID made from its old text, so the same old id turns into the same UUID in every file without the files
   having to agree on a mapping. The script, the takes list, Mute and `original/index.txt` all read the old ids this
   way, and are written as UUIDs the next time they're saved. Recorded takes, which are files named after their line,
   are renamed to the new id when the takes are first read, so no take is lost.
4. **The line editor** makes ids with `crypto.randomUUID()`. Where a browser lacks it, it now makes a version 4 UUID
   from `crypto.getRandomValues` instead of a time-and-random string.

Edge flows: a project opened halfway through being converted (a crash) converts the rest next time, because each id
always turns into the same UUID. Two old projects both get `v1` turned into the same UUID; ids only have to differ
inside one project, so that's fine.

## Screens and states

None change.

## What it touches

- Project data: `script.json` (character and line ids), `takes.json` and `takes/<line>.wav`, `project.json` (Mute's
  character ids), `original/index.txt` and `original/unsure.txt` (DUB-57), `speech.txt`. All still text, now UUIDs.
- Network messages: lines, characters and takes sent to players carry UUIDs as text; the shape is the same.
- Adapters: none new. The JSON codec, the project folder, the desktop app and the web app turn ids into text and back.
- Platform specifics: none.
