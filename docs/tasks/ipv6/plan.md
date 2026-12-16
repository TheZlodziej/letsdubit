# Plan: IPv6 (DUB-20)

| Module | Change |
| --- | --- |
| server/relay adapters/ws | `bind`: an unspecified IPv6 address (`[::]`) opens one dual-stack socket (socket2, IPV6_V6ONLY off); if IPv6 can't be opened, falls back to `0.0.0.0` on the same port and reports it |
| server/relay main | Default listen `[::]:7777`; prints "IPv6 is off, listening on IPv4 only" on fallback |
| client/core profile | `RelayError::Ipv6Brackets`: an address with more than one colon outside brackets, or an unclosed bracket |
| client/ui profile rules | Same rule and message |
| deploy/server | Compose comment: IPv6 on an IPv6-only VPS needs Docker's IPv6 turned on |

Order: failing tests (this commit), core and UI rules, relay listener, docs.

Deviations:
- None in code. One run of the UI suite had a single failure that passed on the next two runs (the disk was nearly full at the time).
