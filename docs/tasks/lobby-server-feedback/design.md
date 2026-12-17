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

## Second round (Jakub, 16 Dec 23:05)

- Start recording without the mic icon. The lobby shows no server address (this replaces point 3 above). The code is centred; Copy code and New code fill the width.
- Local server tab: splitters, status icons, a plain danger Stop at the usual height, an Interface field (`*` by default). The app's own connection uses the interface when one is typed.
- Only people in the party lock the mode and the server's Stop; an empty party is left (`HostPort.leave`, `host_leave`).
- Back: each view change is a history entry (`useBackNav`); a Back arrow in the title bar while there is somewhere to go back to.

Checked in the app: Interface `*`, the running icon, Stop enabled at 30 px with an empty party, no address in the lobby, Online picked with the empty party left, Back returned to Local server, Stop worked. No console errors. Screenshots: [local-server.png](local-server.png), [lobby.png](lobby.png).

## Third round (Jakub, 16 Dec 23:32 and 23:34)

- Stop asks in a confirm dialog when anyone but you is on the server (it was locked before).
- The log fills the main pane; the settings and Start (which turns into Stop) are in the right pane. No splitter above the log.
- The log follows new lines while you are at its end.
- The party code is a button that copies it.

Checked in the app: settings on the right, Start became Stop, clicking the code said Code copied, the log stayed at its end, Stop asked listing Sam and then stopped. No console errors. Screenshot: [stop-dialog.png](stop-dialog.png).

## Fourth round (Jakub, 16 Dec 23:56)

- Simple status icons (`running`, `stopped`); Connected has column names.
- The Interface field is gone (it replaces that part of the second round). The port field shows this computer's address before the port (`ServerStatus.here`), 6767 by default, with Copy beside it; the address field after starting is gone.

Checked in the app: the mask read ws://192.168.1.134:6767, no Interface, Copy said Address copied, the column names showed, no address field. No console errors. Screenshot: [local-server.png](local-server.png).
