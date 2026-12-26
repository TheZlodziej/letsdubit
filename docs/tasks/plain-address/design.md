# DUB-164: One plain address in Local parties

Jakub, 26 Dec: "In local parties you are supposed to use just the server address (without wss - wss is automatically added)", "we should make it one way so copy works the same for both".

- The lobby (host, app player, browser player) and the Local server page show and copy `192.168.1.20:6767`, the same text. The page's Websocket address is called Server address, as in the lobby.
- Join a party's example is plain, and so is the address it remembers. The app joined by a plain one already (DUB-116), with port 6767 when there is none.
- Pasted addresses with ws://, wss:// or https:// still work.
- An address stays whole where the plain one would join another server: a typed wss://, or ws:// without a port.
- Browser link and Website address stay https:// links, to open in a browser.

## Always encrypted

Jakub, 26 Dec: "I think you can force encrypted one because its safer and we already need https for microphone." On the certificate he chose "Encrypt and accept it".

- With no code (a Local party) the app connects over TLS, never over plain ws://, also for a pasted ws:// address and one saved by an older version. There is no fallback.
- The host makes its certificate itself, so the app takes any there. Nobody on the network can listen in; it doesn't tell who the server is. Online servers, and a wss:// address with a name, are still checked.
- The host's own app stays on ws://127.0.0.1, which never leaves the computer.
- A server that can't encrypt (from before 17 Dec, or a bare relay) says "This server has no encrypted connection. Ask the host to update the app."
- A browser uses wss:// for any host typed. From an https page ws:// was blocked anyway. It works once that browser has accepted the host's certificate; the host's Browser link asks for that.

Tests: `tests/integration/relay_ws_client.rs`, `tests/integration/runtime_lobby.rs`, `tests/contract/core_profile.rs`, `tests/ui/local-party-address.test.tsx`, `tests/ui/address-as-shown.test.tsx`.
