# DUB-164: One plain address in Local parties

Jakub, 26 Dec: "In local parties you are supposed to use just the server address (without wss - wss is automatically added)", "we should make it one way so copy works the same for both".

- The lobby (host, app player, browser player) and the Local server page show and copy `192.168.1.20:6767`, the same text. The page's Websocket address is called Server address, as in the lobby.
- Join a party's example is plain, and so is the address it remembers. The app joined by a plain one already (DUB-116), with port 6767 when there is none.
- Pasted addresses with ws://, wss:// or https:// still work.
- An address stays whole where the plain one would join another server: a typed wss://, or ws:// without a port.
- Browser link and Website address stay https:// links, to open in a browser.

Tests: `tests/ui/local-party-address.test.tsx`, `tests/ui/address-as-shown.test.tsx`.
