# Gameplay tests: IPv6 (DUB-20)

GP1 Run the relay with its default address. Host at `ws://[::1]:7777`, join from a second app at `ws://127.0.0.1:7777` with the code: both are in one lobby.
GP2 In an address field type `ws://2001:db8::7:7777`: the square-brackets message shows; add the brackets: it goes away.
GP3 On a computer with IPv6 turned off, start the relay: it starts, and its log says IPv6 is off.
GP4 (When available) Two homes over IPv6 only: host on a relay with an IPv6 address, a friend joins.
