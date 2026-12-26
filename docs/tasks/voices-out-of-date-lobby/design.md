# DUB-166: Projects with voices out of date in the lobby

Jakub, 26 Dec: "add a label that voices are out of date and disallow selecting of this project. if one was select it, unselect it".

- The lobby's project list (Online, Local and Singleplayer) marks such a project "Voices out of date", as Projects says it, and it can't be picked.
- One picked before is unselected, when the lobby opens or while it's open. Picking it again is up to the host once its voices are made; the open lobby hears that by itself.
- In a party the players' cast goes empty ("The cast shows up here once Jakub picks a project") and the clips they have of it go. The project picked again starts with every character on its original voice, as any newly picked project does, and its clips are sent anew.
- A game that is recording is left alone, and so is a lobby still reconnecting, as it isn't known yet whether a game is on.

Tests: `tests/ui/regenerate.test.tsx`.
