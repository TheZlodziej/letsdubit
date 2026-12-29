# DUB-199: A README for players

Jakub, 28 Dec: "Can you make the readme look good? Screenshots of the game etc. links on how to set everything up.
Instructions for every os (since the apps are not signed) and short description why."

## What changes

- `README.md` is for players: what the game is, a screenshot of each step, the downloads, why the system warns about an
  unsigned app, how to open it on Windows, macOS and Linux, and links to set up a server or build the app.
- What only developers need (folders, commands, releases, the updater key, branches) moves to `docs/development.md`,
  with the same words.
- "Download the desktop app" keeps its name: the release notes send people to it.

## Screenshots

`docs/images`, WebP, taken from the app's own UI with the tests' stand-ins for the desktop (`tests/ui/fakes`). The
repository is public, so the video in them is Sintel (Blender Foundation, CC BY 3.0), credited in the README.

## Tests

`tests/docs/readme.test.ts`: every picture, file and heading that is linked to exists, and each system has its steps.
`tests/deploy/desktop-updates.test.ts` reads the updater key steps from `docs/development.md`.
