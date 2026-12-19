# Gameplay tests: Update the desktop app from inside the app (DUB-37)

Setup once: the updater key in GitHub (README, "Updates"). Then two merges to dev, A then B.

GP1 After A: Actions → Desktop release is green; `desktop-dev` holds the four installers, `letsdubit-macos-universal.app.tar.gz` and `latest.json` with version `0.1.<run>` and five platforms.
GP2 Windows: install A from `desktop-dev`. After B is released, start A: Update available names B's and A's versions. Update and restart: the installer's progress window, then the app starts again as B (start again: no dialog).
GP3 macOS: A in Applications (opened once past Gatekeeper); after B, Update and restart replaces it and the app restarts as B.
GP4 Linux AppImage: run A; after B, Update and restart replaces the file and restarts. `.deb`: install A with apt; after B, Update and restart asks for the password, then restarts as B.
GP5 Later closes the dialog; the next start asks again.
GP6 Host a party in A while B is published (restart A in the lobby with the server running is not possible, so: start A with the network off, host, turn the network on, quit, start A and host again before the answer): the dialog only shows after leaving the party.
GP9 In the dialog, release page opens the release in the browser (main: desktop-latest, dev: desktop-dev). With `.deb`, cancel the password prompt: the error names the release page.
GP7 Offline start: no dialog, no error.
GP8 Build locally with `tools/build-desktop`: the app never shows the dialog.
