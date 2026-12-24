# DUB-118: A new party starts without the last one's players

Jakub, 24 Dec: "Start fixing serious ones". Found by 7 of the 9 testers of 24 December.

## Why

Hosting a second party with the same project kept the last party's parts. A character played by someone who wasn't there had an empty "Played by", its clips stayed at 0%, and Start recording stayed grey.

Even with the parts given again, a friend who was in the last party could stay at 0% clips. The app makes a clip once per player, line and round (a round is one time they join), and a new party counted rounds from the start again. The friend's clips looked made already.

## What happens

- A new party starts with Keep original voice for every character, as a newly picked project does (Jakub, 19 Dec 20:12). The project, its characters and lines stay picked.
- A friend from the last party gets their clips again.
- A lost connection that comes back is still the same party, so it keeps its parts.

## Where

`HostSession::following` starts the next party's session from the last one: the project, lines and characters, without the parts, and with the rounds going on. The desktop app's `host_start` uses it instead of copying things itself.

Tests: `tests/contract/core_host.rs`.
