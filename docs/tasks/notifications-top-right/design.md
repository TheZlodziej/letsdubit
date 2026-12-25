# DUB-144: notifications at the top right

Jakub, 25 Dec: "i think the notifications should appear on top right (so they are near the notifications button)".

Changed on 26 Dec (DUB-152): in the window's corner on Windows and Linux too, not under the bell.

- A notification appears just under the bell, where the bell's list opens, on every screen, in the app and in the browser player. It was in the bottom right corner.
- On Windows and Linux its right edge is where the list's is, left of the window's buttons. On a Mac and in a browser, which have none there, it is at the window's edge.
- Several stack downwards, the newest nearest the bell, three at most, as before.
- With the list open nothing pops up over it: what happens then goes in the list as new, and doesn't pop up once the list closes.
- The browser's bar is taller, so both start lower there; the list used to overlap the bar.
- Record no longer needs its own place for them (DUB-134): Finish early is at the bottom, they are at the top.

In Record the first one covers the top edge of the character picker in the app's smallest and default window; a second one covers the picker until closed or gone. Good news goes after 5 seconds; warnings and errors stay until closed.

Tests: `tests/ui/notifications.test.tsx`.
