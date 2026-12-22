# DUB-70: 1.0.0 prerelease

Jakub, 22 Dec 00:33: "We are preparing to release 1.0.0. We want to remove deprecated code (the one that is unused, the
one that server as compatibility later for old versions etc. - we want to keep newest features only so it's clean and
doesn't contain unused/deprecated logic). Create new branch 1.0.0 prerelease from dev ... and from that make another
branches that tasks of cleaning the repo."

`chore/DUB-70-1.0.0-prerelease` starts from dev at afe9c11. Four branches start from it and merge back into it:

| Key | What goes | Branch |
| --- | --- | --- |
| DUB-71 | Reading data that older versions wrote | chore/DUB-71-drop-old-data |
| DUB-72 | Messages and page calls from older versions | chore/DUB-72-drop-old-messages |
| DUB-73 | Code, styles and packages nothing uses | chore/DUB-73-unused-code |
| DUB-74 | Nothing: saved files and parties get versions | feat/DUB-74-data-versions |

No feature changes. Each branch merges here once its tests pass on Windows, macOS and Linux. Then Jakub plays it, and it
goes to dev, then main.

## Gameplay tests

1. First start: the setup wizard, then Projects.
2. A new project from a video: lines and characters found, the voices made, the editor opens with each line's wave.
3. Edit a line, Save: "Making the voices", then the editor again.
4. Dub alone: record, keep, finish early, export with one character muted. It shows in Library.
5. A local party with a second desktop or a browser: join, record, the host sees Progress, export, the player downloads
   the video and the project.
6. Export project, delete it, import it.
