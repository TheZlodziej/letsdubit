# DUB-173: New project waits for the models

Jakub, 26 Dec: "When adding a project with no models there should be an overlay on that dialog telling people to download the project. We do not want to allow project creation without the models. Do not keep it just in the lines detection section because the models are needed for voices splitting too. It should not move to settings but instead start download inplace. the user should be able to change the screen and once it downloads it should move him to new project dialog again (notification button)". "Download the project" is read as "download the models". This replaces the note of DUB-169.

- While any model is missing, "Download the models" covers New project: "A new project needs the models (910 MB)." and Download. Only what is missing counts in the size. Nothing under it can be used, and no project is created, also with the lines not found automatically.
- The progress and Stop are in the same place. A failed download says why there, beside Download. A download that Settings or the setup started is shown too.
- New project then covers only its page, as the editor does while it waits for the models: the sidebar and title bar work. It stays that way until it's closed, so it doesn't move when the download is done.
- On another page, or with New project closed during the download, "Models downloaded" (or "The download stopped") has a New project button. Nobody is moved by themselves. In New project the cover just goes.
- What was picked and typed, with a video dropped on Projects, stays while another page is open. Cancel and Close forget it, except while the models download.
- A `.dubit` file is imported without the models, as before.

Tests: `tests/ui/models-before-projects.test.tsx`.

## Gameplay test

1. Settings, Models, Remove. Drop a video on Projects: New project opens, covered. Download starts there.
2. Open Library meanwhile. When it's done, press New project in the notification: the video is still picked, and it can be created.
3. Start again, turn the network off during the download: it says why, and Download tries again.
