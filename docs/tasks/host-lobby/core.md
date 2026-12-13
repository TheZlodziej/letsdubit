# Core: Host creates a lobby

Core sentence: A host can open the desktop app, set a name and relay once, host a party and get a lobby code to share, and keeps that lobby through short connection drops.

## Acceptance criteria

AC1 Given a first launch, when the host enters a valid name and ws:// or wss:// relay address and presses Continue, then the profile is saved with a new computer ID and Home opens; on later launches Home opens directly.
AC2 Given an invalid name or relay address, when the host looks at H0 or Settings, then Continue or Save is off and the field says why.
AC3 Given a reachable relay, when the host presses Host a party, then the relay answers with a unique code of three letters and three digits and a host token, and the Lobby screen shows the code as KXR-428 with Copy code, Copy link and the host in People.
AC4 Given an open lobby, when the host's connection drops and comes back within 5 minutes, then the app takes the lobby back with the same code without the host doing anything, and the sidebar shows Reconnecting and then Connected.
AC5 Given a host away for more than 5 minutes, or a host that presses Leave party, when time runs out or the host leaves, then the relay forgets the lobby and the code stops working.
AC6 Given an unreachable relay, when the host presses Host a party, then the app says it cannot reach the relay at that address and offers Try again.
AC7 Given Copy code or Copy link, when pressed, then the clipboard holds "KXR-428" or the join link and the screen says "Code copied" or "Link copied".
AC8 Given the Lobby, Home and First launch screens, when compared with the design canvas (H0, H1, H4) in light and dark, then layout, text and colours match.

## In scope

Relay lobby registry for hosts; client/core host session and profile; desktop adapters (profile file, random, WebSocket); UI screens H0, H1 shell with Settings, H4 lobby shell.

## Deferred to backlog

Players (DUB-5), project picker contents (DUB-6), cast (DUB-9), Start recording (DUB-11), speech model (DUB-7), dubbed videos (DUB-14).

## Modules touched (rough)

server/relay (rooms, ports, adapters), client/core, client/adapters/*, client/desktop, client/ui (features/welcome, features/home, features/lobby, components, ports, adapters/tauri).
