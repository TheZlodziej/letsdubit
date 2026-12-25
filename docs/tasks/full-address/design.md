# DUB-125: The whole server address in Join a party

Jakub, 25 Dec: "why is this doing the ... on ip address on web? thats unnecessary (especially because it would all fit...)"

## Why

In the browser's Join a party > Local, the address field is made exactly as wide as its text, so the port follows right after it (DUB-36). 192.168.18.210 is 117.6 px wide, but Safari rounds the field down to 117.59 px. The text is then a hair too wide, and once the caret is in another field, Safari cuts it with "…". Chrome shows the whole address.

Made to happen in WebKit on Linux with the Mac's character width (8.4 px), before the fix and not after. Not yet checked in Safari itself.

## What happens

- The address field is 3 px wider than its text, and takes the 3 px back from the gap after it: the port stays where it was.
- A computer name too long for the whole field is still cut with "…".
- No other field is sized to its text. The app's Join card has one field for the whole address, with room to spare.

Tests: `tests/ui/full-address.test.tsx`.

Gameplay test: in Safari, open the website, Join a party > Local, type 192.168.18.210, then click the port. The whole address stays.
