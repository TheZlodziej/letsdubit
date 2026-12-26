# DUB-155: New project's layout with a video picked

Jakub, 25 Dec 23:43, on the window with a video picked: no red highlight, even spacing of From, To, Quality and Name, errors only in the drop area or next to their field, Replace goes back to the drop area (with another icon), and Name doesn't change its place. Drawn first and agreed on over five drafts, 26 Dec 00:48 to 01:09.

## Now

- Name is first, over the whole width, with or without a video.
- Under it, under the Video label, is the drop area or the picked video's picture. Both are 174 px high (the drop area was 200), so nothing around them moves.
- The drop area has a plain border. It is dashed only while a file is held over it.
- Beside the picture are From and To, then Quality (YouTube only). The 28 px between them hold From and To's error.
- The video's own name isn't shown apart: Name shows it in grey until something is typed.
- Change video is on the picture, with a back arrow, and shows the empty area again. A typed name stays, and so does the YouTube link.
- Name, From, To and Quality have Use default.
- A line in one row with "Find the characters and lines automatically" parts the video from how its lines are found.

## Errors

- A refused file is said in the drop area. If it was dropped on a picked video, the empty area comes back with the error in it.
- A wrong link is said under the link, a wrong From or To under them, and a stopped model download beside Download.
- A project that couldn't be made (a full disk, no FFmpeg) has no field to blame, so a notification says it and the dialog stays open.
- No button is edged in red. A wrong text field keeps the red edge it has in the whole app: it shows which of From and To is wrong.

A file dropped while YouTube is chosen is taken, and switches to File.

## Tests

`tests/ui/new-project-and-projects.test.tsx`, "DUB-155".
