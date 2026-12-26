# DUB-177: The models' download, the same everywhere they are needed

Jakub, 26 Dec: "I dont like that dialog overlay. It should be grayed out new project dialog and on it, there should be download models with a nice UI." "That overlay should be reused across every component that needs the model (like lines editor when you open it should also look similar)." "this should be integrated into the new project dialog and should cover it fully". On the pictures, with a ring for the progress: "make the progress more consistent with the rest of the app but other than that looks good."

Canvas: "Download the models", https://claude.ai/artifact/CqZmJkyYTGM2j5xp8dz27Q#artboard-ModelsANewBefore. This replaces the look of DUB-67 and DUB-173, not what they do.

- One component, `ModelsDownload`, has no box of its own. What needs the models is grey behind it, to every edge.
- Before: an icon, "Download the models", what needs them with the size, and Download. During: the app's bar with the percentage beside it, as on Result (DUB-174), and the red Stop (DUB-176). Failed: "The download stopped", why, and Try again. Nothing moves between them.
- New project and Regenerate (All, Characters and lines): over the dialog. Close stays.
- The line editor: over the editor. The sidebar and title bar work.
- Regenerate voices, and Try again on an unfinished project: over Projects, with Cancel. Once the models are here it goes on with what was asked. After Cancel it doesn't.
- Export, Original voices: exporting works without them, so nothing is covered until Download there is pressed. Cancel goes back.
- Settings and the setup keep their list.

Why a download failed is a few plain words without the address, like "Can't reach the server" (found on the Mac, 26 Dec: a refused connection showed the whole address twice).

Regenerate and Try again only said an error before.

Tests: `tests/ui/models-download.test.tsx`, `tests/ui/models-before-projects.test.tsx`, `tests/ui/models-before-editing.test.tsx`.

## Gameplay test

1. Settings, Models, Remove. Open New project, the line editor, and Regenerate, Characters and lines: each is grey with the same download on it.
2. Download in one of them, Stop, and Download again. Nothing moves, and it goes away when it's done.
3. Remove them again. Regenerate, Voices on a project, then Download: the voices are made once the models are here.
