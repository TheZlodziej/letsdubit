# DUB-169: A video dropped on Projects, missing models in New project, and a player who comes back

Jakub, 26 Dec, to doing the testers' findings 73, 77 and 8: "i think 8. is already done but u can check. rest is good."

- **73** A video dropped on Projects opens New project with it picked. This changes DUB-83, which refused it. Project files are imported as before, and a video dropped with them is left out. A file that is neither says "notes.txt isn't a video or a project file". While something is dragged over the list it says "Drop a video or a project file here". A video no project can be made of is refused in New project, as when it's dropped there.
- **77** With "Find the characters and lines automatically" off, a project could be created without the models, and then not edited. New project now says "Editing the project needs the models (910 MB).", with Download, where it says what finding the lines needs otherwise. It can still be created. The editor's lock (DUB-67) stays.
- **8** Leave party already asks first during a recording. But who came back had no character: only a dropped connection or a reload kept it. Now whoever leaves during a recording and joins again under the same name, in the app or the browser, has their characters again, with their clips and saved takes.
  - Not a character the host gave to someone else or gave the original voice meanwhile.
  - Not a player the host removed: Remove player says their characters go back to the original voice (DUB-85).
  - Only in the same recording. Leaving the lobby still frees the characters.
  - If the host's app closes and is opened again after they left, they come back without it.

Tests: `tests/ui/project-files.test.tsx`, `tests/ui/models-before-editing.test.tsx`, `tests/contract/core_games_gone_wrong.rs`, `tests/integration/runtime_lobby.rs`.

## Gameplay test

1. Drag a video from Finder onto Projects: New project opens with it. A `.dubit` file is still imported, and a text file is refused.
2. Settings, Remove models. New project, pick a video, turn off finding the lines: it says editing needs the models.
3. Record in a party. A player presses Leave party, then joins again with the same name: they're on Progress with their character and their saved lines.
