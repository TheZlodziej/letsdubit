# Core: IPv6 (DUB-20)

Core sentence: A host and players can use a relay or local server reached over IPv6, so that a party works on networks without IPv4.

## Acceptance criteria

AC1 Given the relay started with its default address, when a client connects to `[::1]` and to `127.0.0.1`, then both connect and can host and join the same lobby.
AC2 Given the address fields, when the host types `ws://[2001:db8::7]:7777` or `wss://[::1]/relay`, then they are accepted; `ws://2001:db8::7:7777` shows the square-brackets message.
AC3 Given an IPv6 relay address, when a player joins with the code (desktop) or the join link (browser), then they reach the lobby; the join link keeps the brackets.
AC4 Given a computer without IPv6, when the relay or local server starts, then it listens on IPv4 and logs that IPv6 is off.

## In scope

Dual-stack listening in the relay's WebSocket adapter; address rules in the core (shared by desktop and browser); join links; compose file.

## Deferred to backlog

Choosing which address to share (DUB-22 lists them); link-local addresses with zones.

## Modules touched (rough)

server/relay (ws adapter, main), client/core (profile/address rules), client/ui (address error text), deploy compose.
