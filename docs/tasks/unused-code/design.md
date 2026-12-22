# DUB-73: Remove code nothing uses

Part of [DUB-70](../prerelease-1.0.0/design.md). Found by searching for every export, page call, port member, Rust
function and style class, and checking each result by hand.

## What goes

1. "Mic ready": every player told the host whether their mic works, but no screen has shown it since the lobby changed.
   Each player's own mic level and help stay.
2. "New code" for a party, the server's list of addresses and its IPv6 mark, which no screen asks for. The server's log
   still says when IPv6 is off.
3. Functions only their own tests called: the next palette colour, the next character, video time to playback time and
   back, the server's lobby count, "is in your party".
4. Styles for screens that are gone, and `export` on what only its own file uses.

## What stays

- Every colour and size in `tokens.css`: it is a copy of the canvas's Brand artboard.
- Packages: each one is used.
