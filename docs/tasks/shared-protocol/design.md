# Shared protocol

Who: both (no screen of its own; every multiplayer feature uses it).
Problem: hosts, players and the relay must agree on what they send. The relay must route without understanding game content, and big files (clips, takes, the final video) must travel in pieces small enough for the relay now and Steam later.

## Flows

1. A host asks the relay for a lobby and gets a short code plus a secret token to take the lobby back after a drop.
2. A player joins with the code and a name. The relay accepts, or says why not: no such lobby, name taken, name invalid, lobby full (8 players).
3. A player who dropped joins again with the same name and gets their old place back (the relay says "rejoined").
4. The host sends a message to one player, to all players, or a player sends to the host. The relay forwards without reading the content.
5. A file is cut into 256 KB pieces. Each piece says which file, which piece, how many in total, the file's size and its checksum. The receiver puts pieces back together in any order, can list missing pieces (for resume), and rejects a file whose checksum does not match.
6. Every frame starts with a protocol version. A client with another version gets a clear "update your app" error.

Edge flows: malformed or oversized frames get an error and are dropped; the connection stays.

## Screens and states

None.

## What it touches

- Network messages: all relay control messages, the forwarding envelope, file pieces.
- Adapters: none. Game messages inside the envelope are encoded by a client-side codec adapter (DUB-4).
- Providers: none. The format and the checksum are written with the standard library only, so the relay and every client share one crate.

## Non-goals

- Game messages (lobby state, characters, takes): defined by the features that need them.
- Relay behaviour: DUB-4 (create lobby, host resume) and DUB-5 (join, rejoin).

## Open questions

- None. Names are compared ignoring case ("Jakub" and "jakub" are the same player). Codes are three letters and three digits, shown as KXR-428 like the design canvas's lobby screen, without look-alikes (no I, O, 0, 1).
