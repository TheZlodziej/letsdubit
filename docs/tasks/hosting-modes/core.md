# Core: Where to host (DUB-22)

Core sentence: A host can choose to play alone, on a local server they start from the app, or on an online relay, so that a party at home needs no rented server and the host can see and manage who is connected.

## Acceptance criteria

AC1 Given Host a party, when it opens the first time, then Alone is picked, there is no code panel and Dub alone is the start button; the choice is remembered.
AC2 Given Online, when the host opens it, then the address is the default from the defaults file (or empty without one), Use default restores it, and Generate a code makes a lobby there.
AC3 Given Local network with the server stopped, when the host looks at the panel, then it says the local server is off with Open Local server; Generate a code is off.
AC4 Given the Local server tab, when the host picks a port and presses Start, then it says Running on port N and lists this computer's addresses; a taken port says it is in use.
AC5 Given a running local server and Local network, when the host presses Generate a code, then a lobby is made on it and a player connecting to one of the listed addresses can join with the code.
AC6 Given people connected to the local server, when the host looks at the tab, then each is listed (name, device, address) and Disconnect drops them; the host's lobby shows them gone.
AC7 Given a running local server, when the host presses Show logs, then connections, lobbies, joins, leaves and disconnects appear with times; Copy logs copies them.
AC8 Given any screen, when the host looks at the sidebar, then there is no connection status; it shows in the lobby panel when hosting Local or Online, and in the player's lobby.
AC9 Given an open party, when the host changes the mode or stops the server, then the app asks first and ending tells the players the party ended.
AC10 Given H4 with each mode and H7, when compared with the canvas in light and dark at the smallest window, then they match.

## In scope

Mode switch and Online address in the lobby; defaults file; embedded relay with owner view (connections, disconnect, log); Local server tab; status moved out of the sidebar; Connection group gone from Settings (with DUB-21).

## Deferred to backlog

Serving the browser web client from the local server, and joining by address (next task: joining a party); finding local servers automatically; port forwarding help; password-protected servers.

## Modules touched (rough)

server/relay (rooms: owner view and kick, log events; library use), client/core (hosting mode in profile), new desktop adapter for network addresses and defaults file, client/desktop (start/stop server commands), client/ui (lobby, new features/local-server, sidebar, player lobby).
