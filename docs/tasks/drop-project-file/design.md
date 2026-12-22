# DUB-83: Drop a .dubit file on Projects to import it

Jakub, 22 Dec: "dropping a .dubit file on projects tab should start importing the project"

- While a file is dragged over the window on Projects, the list is covered by the app's drop zone, as in New project:
  "Drop a project file here".
- Dropping a `.dubit` file does what Import project does with it: "Importing <file>…", then the project is in the list and
  "Imported <name>". A project already in Projects is asked about first.
- Several `.dubit` files are imported one after another. Other files dropped with them are left out.
- With no `.dubit` file among them, nothing is imported: "notes.txt isn't a project file. Use DUBIT.", as New project
  says for a file that isn't a video.
- Nothing happens while a project is being imported or exported (Import project is off then too), or while a dialog is
  open on Projects: New project takes the drop itself.

## How

`PickerPort.onFileDrag`, which New project already uses, tells Projects about the drag. Nothing changes in the core or on
the desktop side.

## Tests

`tests/ui/project-files.test.tsx`: the drop, the zone while dragging, several files, a file that isn't a project, a
project already there, New project open, an import running, and the zone's stylesheet rule.

## Gameplay test

Drag a `.dubit` file from File Explorer over Projects: the drop zone covers the list. Drop it: the project is imported.
Drop it again: it asks before importing a second copy. Drop a video: it says it isn't a project file.
