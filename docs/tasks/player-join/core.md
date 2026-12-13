# Core: Players join by code

Core sentence: A player on desktop or in a browser can join the host's lobby with a code and a unique name, see who else is there, and gets their place back on their own after a drop.

## Acceptance criteria

AC1 Given a valid code and a free name, when a player presses Join party (desktop or browser), then they see P2 with the host and every player, and the host's People shows them with their device.
AC2 Given a name a connected player already uses (any case), when Join is pressed, then the field says "<name> is already in this lobby" and the player stays on P1.
AC3 Given a wrong code or a full lobby, when Join is pressed, then P1 says "No party with this code" or "This party is full (8 people)".
AC4 Given a joined player whose connection drops, when it comes back, then the app rejoins with the same name without the player doing anything, shows a banner meanwhile, and the host sees them disconnected and then connected.
AC5 Given the host drops or leaves, when a player is in the lobby, then the player sees the matching banner or "The party ended."
AC6 Given the browser, when the player opens /j/KXR-428, then P1 opens with the code filled in; the name from last time is filled in too.
AC7 Given the browser, when the mic is allowed, then Microphone shows the device and a moving level, and the host sees "Mic ready"; when blocked, Join stays off and the screen says how to allow it.
AC8 Given P1 and P2 in desktop and browser, and H4 with players, when compared with the canvas (P1, P2, H4) in light and dark, then layout, text and colours match.
AC9 Given the PlayerSession and game messages, when built for the browser, then the same Rust code runs there (WebAssembly), and client/core stays free of third-party crates.

## In scope

PlayerSession, game messages and codec, WASM bridge, browser and desktop player clients, P1, P2, host People from real players.

## Deferred to backlog

Cast on P1 before joining; Test mic and playback (DUB-11); Kick button.

## Modules touched (rough)

client/core, client/adapters/codec-json, client/wasm, client/desktop, client/web, client/ui (features/join, features/player-lobby, adapters/browser, adapters/wasm), client/web/Dockerfile.
