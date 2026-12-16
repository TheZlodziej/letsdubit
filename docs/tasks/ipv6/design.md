# Design: IPv6 (DUB-20)

Who: host and players (desktop and browser), and whoever deploys the relay.
Problem: "My friends and I only have IPv6 between us (or the VPS has only an IPv6 address), and the party can't connect."

## Flows

1. Online relay on a VPS with an IPv6 address: the host types `wss://dub.example.net/relay` (a name with an AAAA record) or `ws://[2001:db8::7]:7777`. Hosting and joining work the same as over IPv4.
2. Relay deployment: the relay listens on IPv6 and IPv4 at once by default (`[::]:7777`, both kinds). Docker compose publishes the port on both.
3. Local server (DUB-22): it listens on both too, and lists the host's addresses for players, IPv4 and IPv6, e.g. `ws://192.168.1.20:7777` and `ws://[fd00::20]:7777`.
4. Join links and browser players: a link built from an IPv6 address keeps the brackets.

Edge flows:
- An address typed without brackets (`ws://2001:db8::7:7777`): the field says "Put an IPv6 address in square brackets, like ws://[2001:db8::7]:7777".
- A link-local address (`fe80::…`) needs a zone (`%eth0`) that browsers refuse: it is never offered as an address to share.
- A computer with IPv6 turned off: listening falls back to IPv4 only and says so in the server log.

## Screens and states

No new screens. Address fields (Online relay, Join) accept bracketed IPv6 addresses; the error text above is new. Local server's address list (DUB-22) shows IPv6 lines.

## What it touches

- Relay: listening on IPv6 and IPv4 together; health check over either.
- Network messages: none.
- Adapters: WebSocket listener (dual-stack), relay address rules in the core.
- Platform specifics: Windows listens on IPv6 only unless dual-stack is asked for; Linux and macOS follow a system setting. Docker needs IPv6 turned on in its network for an IPv6-only VPS.

## Open questions

- Testing over a real IPv6 network between two homes: manual, in the gameplay tests. Answered.
