# DUB-124: making and managing projects

Findings 71, 74, 123, 136, 137, 154, 161, 162, 163 and 169 of the tests of 24 December. Jakub, 25 Dec: "9. you can use triangle/trapezoid method for that menus (all of them) instead of increasing the visible size. that way its snappy and still works as intended. Rest of them look fine".

| Finding | Before | Now |
| --- | --- | --- |
| 154 | Starting the app twice, or double-clicking a `.dubit` file, opened a second copy, which could break a project the first was making | One copy for each data folder. The second start brings the first to the front, hands it the file and ends |
| 123 | A project opened while its cut was running showed the old lines, and Save wrote them over the new ones | It's busy from the moment the cut starts. An editor that is open anyway waits for the cut and loads the lines again |
| 161 | A video without sound couldn't be dubbed | Its sound is silence: no lines are found, and its voices and background are empty. Finding the lines and splitting the sound run no model on it |
| 136 | A video lower than 720 pixels with an odd height couldn't be used | The height is rounded down to an even number |
| 74, 137 | After leaving Projects and coming back, a row read "Copying files… 0%" and "Stopping…" was gone | The app keeps the last row it told for each project it works on, and Projects gets that one |
| 163 | A YouTube download stayed at 0% | yt-dlp's lines end with `\n`, FFmpeg's with `\r`: both are read as they come |
| 162 | Try again forgot the choices of New project | They are kept in `letsdubit.json` (`find`). Without finding lines, Try again doesn't ask for the models |
| 71 | A submenu closed when the mouse crossed another item on its way there | See below |
| 169 | The second click of a double-click on Create project opened the project under the button | A row opens only when both clicks were on it. The same in Library |

## One copy (154)

`client/adapters/one-copy`, standard library only. The first copy holds a lock on `open.lock` in the app's data folder and listens on 127.0.0.1; the port and a random word are in `open.txt`, which only this user can read. A second copy sends the word and its files there, and ends before it has a window. Nobody answering for 10 s also ends it: two copies must never run.

By data folder, not by the app's name or identifier (as Tauri's own plugin does): apps with `LETSDUBIT_DATA_DIR` set or another identifier have other projects and run side by side. A copy that is closing takes no more files: one started then, as after an update, waits for it to end and takes its place.

The opened file goes to Projects, which the app shows, asking first when something isn't saved. During a recording it stays there: the file is imported the next time Projects is open.

## Submenus (71)

While the mouse is between the place where it left the item and the two near corners of the open submenu, and isn't going back, the items under it don't take over. Outside the triangle they do at once. A mouse that rests on another item for a quarter of a second picks that one. `Menu.tsx` is the only component with submenus, so every one has it.
