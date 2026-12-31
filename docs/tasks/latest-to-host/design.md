# DUB-206: Hosting online needs the latest version

Jakub, 31 Dec: "lock creating online lobby if you dont have latest version"

## What changes

- When there's a newer version, Host a party on **Online** can't open a lobby. The card says "Update the app to host online."
  and its button is **Update**, which opens the Update available dialog. Later closes the dialog; the card stays locked.
- **Host party** looks for a newer version again each time it's pressed on Online, so an app left open for days is locked too.
  When it finds one, the dialog opens instead of the lobby.
- **Local**, Singleplayer and joining a party stay open to any version.

## Edges

- The app can't find out (no network, GitHub down, a release being replaced): hosting works. The look takes 5 seconds at most.
- A lobby that is already open stays open when a new version comes out, also when it's opened again after a crash.
- Leaving Play, picking Local or joining a party while it looks: no lobby opens.
- A build that doesn't update (`pnpm dev:desktop`, local builds) is never locked. A `dev` build compares itself with the
  latest `dev` build, as its updates do.
- The app checks this, not the server, so versions from before this task can still host.

## Gameplay test

With an older build that has this change: Play, Online shows Update; Later keeps it; Local still hosts; Update and restart, then
Host party opens a lobby.
