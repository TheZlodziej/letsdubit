# DUB-24: Join a party on any server

Jakub, 16 Dec: hosting can now be alone, on a local server or online (DUB-22); "When you finish, we will work on joining a party." Then: "continue until you are done with rest of the tasks".

## Problem

The desktop app joins through the profile's relay address. Since DUB-21 the setup wizard asks for none, and since DUB-22 the host may run the party on a local server, so a player has nowhere to say which server the party is on.

## What changes (desktop app)

Join a party (canvas P1, desktop) gets a **Party server** field above Lobby code:

- Filled with the last server you joined through; else the relay you host online with; else the build's default relay (`defaults.json`); else empty.
- Checked like the host's relay address (ws:// or wss://, a host, IPv6 in brackets). Join party stays off until it is valid.
- **Use online** puts the default online relay in the field (shown only when the build has one).
- Help text: "The address the host gave you. Use online for a party on the internet."
- If the server can't be reached: "Can't reach the party server. Check its address."
- The address is remembered after a join.

The browser player is unchanged: its page already knows its relay.

## Core and wiring

- `PlayerPort.join(code, name, server?)`: the desktop adapter passes the server to `player_join`, which checks it with `check_relay` and starts the player session on it. The browser adapter ignores it.
- `Platform.joinServer?: { load(), save() }`, a browser-storage store (`letsdubit.joinServer`), given by the desktop composition root.

## Tests

- UI: the field shows, prefilled in that order; a bad address shows the relay message and keeps Join off; Use online fills the default; joining passes the server and remembers it; the unreachable text names the server.
- Desktop: `player_join` refuses a bad address (unit test on the check).
- Gameplay: host on the local server, a second copy joins with `ws://<ip>:<port>` and the code.
