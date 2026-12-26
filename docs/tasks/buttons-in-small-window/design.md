# DUB-162: Projects' buttons in the smallest window, Library's Name column and closed lobbies

Found on the Mac on 26 Dec (also finding 171 of 24 Dec): at 960 px with the sidebar open, Delete and More were cut off. The columns needed 756 px and the table has 694. They were as wide before DUB-160.

- Every column but Name is as narrow as the longest thing it holds: 1:02:05, 1023 MB, a full date. The gaps are 8 px instead of 16. In a wider window the free room spreads the columns as before.
- It fits with the scrollbar that Windows puts beside a long list too.
- Library always fitted. Its Name column can be resized now, as in Projects (Jakub, 26 Dec 10:50: "library should also have resizable name column"). The two tables share the code and the spacing, and each keeps its own width.

## A Library video whose file is gone

Jakub, 26 Dec 10:52 and 10:54. This replaces DUB-160's message.

- Reveal in File Explorer always shows the export's folder, selected, as Projects does with a project's.
- The picture is black with a no-video icon, in the size of the others, and there is no Play. One exported without Dubbed video looks the same.
- Double-clicking it says why in an info notification.
- While watching, Next and Previous skip it without a message, also when the file went after the list was read.
- The list is read again when you come back to the app.

## Back and Forward skip a lobby that is closed

Jakub, 26 Dec, on DUB-160's deleted projects: "is it also the case for non-existing lobbies?" Back went to the Play page in their place, or to the join form in the browser.

- The history tells an open lobby from the choice of modes. Both are the Play page, so it has one of them at a time: Back skips the other.
- Record, Result and Local server are skipped the same way once they have nothing to show.
- It counts for the host, a player in the app or the browser, and Singleplayer after Change mode.
- A new party takes the place of the old one: Back to Lobby goes to it.

Tests: `tests/ui/back-skips-closed-lobbies.test.tsx`, `tests/ui/watch-in-library.test.tsx`, and `tests/ui/dates-and-size.test.tsx` counted the room without what is around the table; now it counts all of it.
