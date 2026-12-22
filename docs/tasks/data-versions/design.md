# DUB-74: Versions for saved files and parties

Part of [DUB-70](../prerelease-1.0.0/design.md). Jakub, 22 Dec 00:43: "while at it, add versioning too so we can update
it without nested ifs..."

## Saved files

`profile.json`, `videos.json` and a project's `letsdubit.json`, `script.json` and `takes.json` each have a version and a
list of steps. A step turns one version into the next. Reading runs the steps a file still needs, in order, so the rest
of the app only knows the newest shape.

To change a file later: change its struct and add one step to its list. The version written is the number of steps
plus one, so there is no number to keep in step.

- A file without a version is version 1: that is what `profile.json` and `videos.json` are today.
- `videos.json` was a plain list, which has no room for a version. Its first step puts the list under `videos`.
- A file from a newer app is never read halfway or written over. A project file (`.dubit`) or `profile.json` like that
  says to update the app; a project like that isn't listed.
- Importing a `.dubit` reads its script and takes too, so one that can't be opened is refused at import.

## Parties

`VERSION` in `shared/protocol` is one number for everything apps send each other: the relay's frames and the party's
messages. Raise it when either changes. DUB-72 and DUB-73 changed messages, so it is 2 now. Different versions can't
play together, and both sides say so: a player who joins, and a host whose server runs another version. Apps from before
1.0.0 don't have that message; they stay unconnected.

## Not here

A project's made voices need no version yet: when they're first made another way, that version marks them and any
project without the mark makes them again.
