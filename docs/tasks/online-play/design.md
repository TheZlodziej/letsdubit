# DUB-34: Play online through the relay

Jakub, 18 Dec 00:43: "Okay let's work on the server version now with relay".

## Goal

A party hosted Online (relay plus web app) works end to end, the same as a Local server party, and then runs on a real server with HTTPS.

## Steps

1. Run the relay and the web app on this PC, host Online from the desktop, join from a browser by the `/j/CODE` link: join, clips, the Original waveform, takes, export download, and rejoin.
2. Fix what breaks, each with a regression test.
3. Deploy with `deploy/server` and `deploy/web` (Caddy, HTTPS, `/relay`) to a server and domain Jakub picks, then make that the app's default relay.

## Found so far

- Table headers had no gap between columns: "Lines" (right-aligned) ran into "Played by".
- The lobby's code buttons (Copy code, Copy browser link, New code) ran out of the side panel.
