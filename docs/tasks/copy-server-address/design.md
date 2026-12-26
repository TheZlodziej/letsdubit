# DUB-163: Copy gives the server's address, and Play off for a missing video

## A Local party's address

Jakub, 26 Dec: "The copy should copy server address not website address because app players (we prioritize) need the server link". This replaces DUB-161, and his choice of 19 Dec 21:47 (the web app's address).

- Host, app player and browser player all copy `ws://192.168.1.20:6767`. The lobby shows it without `ws://`, as before.
- A browser player joined over `wss://`, with a certificate the app doesn't know. The server answers `ws://` on the same port, so the copy has that.
- Pasted into Join a party it joins, in the app and in the browser. The example in the app's field starts with `ws://` too.
- The host's Browser link stays the website's.

Tests: `tests/ui/local-party-address.test.tsx`, `tests/ui/local-multiplayer.test.tsx`.

## A missing video's Play

Jakub, 26 Dec: "disable the watch button instead of hiding it". Play is off in the row and in its menu, also for an export without Dubbed video.

Test: `tests/ui/watch-in-library.test.tsx`.
