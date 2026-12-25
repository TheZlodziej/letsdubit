# DUB-149: New project and Projects problems

Ten findings from the test rounds, agreed with Jakub on 25 Dec. On the YouTube link he added: "do not check it as you type (unless its error check then sure but do not search for the video until enter is pressed)". New project was redesigned since they were found (DUB-142), so each was looked for again first: all ten were still there. No buttons are added, and nothing regenerates by itself.

| Finding | Before | Now |
| --- | --- | --- |
| 135 | A connection that dies during the model download was waited for forever, and Stop did nothing | It gives up after 30 s without a byte and says so. Stop works at once |
| 84 | Stop was only looked at when the percentage changed, and never while the voices were split and saved | Asked for in every step, also while the percentage stands still. What a model is working on at that moment is waited for, a few seconds |
| 75 | The bar stood still while the lines were found | A light runs along the bar of a project that's worked on |
| 76 | New project showed a bar and a number, Projects nothing | Both say "Downloading the models, 62%": New project over its bar, Projects in its status bar |
| 80 | The error for a YouTube link was at the bottom of the window | It's under the field. While typing, only a text that can't become a YouTube link shows it; the video is looked up on Enter or Paste, as before |
| 166 | A file with only sound was accepted | Refused right away: "It has only sound, no picture". A song's cover isn't a picture |
| 140 | A video under a second left Create project grey | It's refused as any other file that can't be used: "It's shorter than 1 second" under the button of the empty area (Jakub, 25 Dec 23:12). With a good video picked, that one stays |
| 78 | Choosing a part was blind, and a To before From became 1 second | The picture shows the time in the field being used, also while typing. The field keeps what was typed and is marked, with the reason. Times past the video's end still become its end (Jakub, 15 Dec) |
| 70 | "Voices out of date" couldn't be pressed | It opens the window the line editor already has, Regenerate the voices |
| 138 | With its folder missing, Projects said "No projects yet" | It says the folder can't be found and where it was; New project and Import project are off. It looks again when the app gets the focus back |

## Errors move nothing

Jakub, 25 Dec 23:06, on the wrong link: "the error should not move the rest of the UI". An error under the link, under Select from files and under From and To lies over room that is empty anyway, at most two lines, whole on hover. Quality sits level with the picture's button, which leaves that room under From and To.

Nor is any in the buttons bar (Jakub, 25 Dec 23:17: "it's not place for that (unless you color the input too and make the error appear like that everywhere)"): each is at what caused it, with that field or button edged in red. A bad file picked with Change video is said under Change video, and a model download that stopped beside Download. Why the project couldn't be made is under the video too, with nothing marked, as no field caused it.

## Stop while the voices are made

The lines are found and saved by then, so the project stays ready with them, and reads "Voices out of date". Pressing that makes the voices, without finding the lines again.

## The picture of a YouTube video

It isn't downloaded yet, so the picture comes from YouTube's own preview pictures (yt-dlp calls them storyboards): small pictures every few seconds, many on one sheet. A video without them keeps its usual picture.

## Tests

`tests/ui/new-project-and-projects.test.tsx`, `tests/contract/core_speech.rs`, `tests/contract/core_original.rs`, and inline tests in the crates.
