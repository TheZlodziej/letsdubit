# DUB-107: The server address stays on one line

Jakub, 24 Dec: "increase the size of of the right side a little bit (or decrease font size of ip address) to make sure the ip address stays in single line".

## Why

In a local lobby, 192.168.18.210:6767 needs 238 px at 22 px, more than the Party panel leaves beside Copy and Close lobby. The last digit went to a second line.

## What happens

- The address is 18 px, not 22. The longest one, 255.255.255.255:65535, fits. The panel keeps its width, so the cast keeps its room.
- A player's lobby shows the address as the host's does, without ws://, which would not fit either.
- A long computer name or IPv6 address still wraps, so all of it can be read.
