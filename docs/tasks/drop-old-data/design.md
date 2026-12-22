# DUB-71: Stop reading data from older versions

Part of [DUB-70](../prerelease-1.0.0/design.md). 1.0.0 reads only what the version before it (dev at afe9c11) writes.

## What goes

1. The app's old name: moving its data folder, its project file and its page settings (DUB-23).
2. Character and line ids that aren't UUIDs (`v1`, `l1`; before DUB-60). `Id::read` goes, `Id::parse` stays: a file with
   another id can't be read.
3. Marks of how a project's voices were split and made (`split-by.txt`, `original/reclaimed`), which only told older
   splits apart.
4. "Updating project". Making a project's voices when it's opened stays, since a project can still lack them (the app
   closed while they were made): it says "Making the voices", as after a Save.
5. Removing the smaller speech models that versions before 20 Dec offered.
6. Fields filled in when an older file lacks them: the browser link base in `profile.json`, `normalized` in `takes.json`.

## What it does to what's on a computer

- A project with older ids stays in Projects, but its lines and takes can't be read. Nothing in it is changed or deleted.
- A `profile.json` without a browser link base counts as none: the setup wizard runs.
- Settings, models and UUID projects from the version before are read as they are.
