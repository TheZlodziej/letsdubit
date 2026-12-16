# DUB-25: Lobby and Local server feedback (Jakub, 16 Dec, 22:51)

1. The lobby's start button says **Start recording**, also with nobody else in the party (it was "Dub alone").
2. Local network with the server off: **Open Local server** is full width, and "The local server is off" is gone.
3. Local network with the server on: the addresses are read-only fields under **Party server**, like the Online relay field, instead of plain text.
4. **Codes**
   - Starting the local server makes a code at once (Local network is picked), unless a party is already running.
   - **New code** next to Copy code, for the local server and Online: the party is left and hosted again with a new code.
   - With people connected, New code first says who will be disconnected ("Ola and Sam will be disconnected"), with **Make a new code** and **Cancel**.
5. **Local server tab**, redesigned:
   - Left: Port and Start on top; the log below it, always shown, with Copy logs and Clear.
   - Right pane: the status (icon and Running or Stopped), the full address(es) when running as read-only fields with Copy, a big red **Stop**, then who is connected with Disconnect.
   - No explanatory text lines.

## How

- UI only, plus `HostPort.newCode(relayUrl)`: the desktop leaves the lobby (`host_leave`), then hosts again on the same server.
- `LocalServerScreen` gets `onStarted(status)`; the app picks Local network and hosts on `ws://127.0.0.1:<port>` when no party is running.

## Checked in the app (16 Dec)

Two copies on a local server on port 7791: starting the server made code VGW-832; the address showed as a read-only field; Sam joined; New code said "Sam will be disconnected."; Make a new code gave BKA-536 and Sam was gone. No console errors. Screenshots: [local-server.png](local-server.png), [new-code.png](new-code.png).
