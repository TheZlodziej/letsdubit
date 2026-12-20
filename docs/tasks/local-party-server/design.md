# DUB-50: A local party and its server are one

Jakub, 20 Dec 05:10: "host a party local button should automatically start local server. The Local server pane should be hidden until the server is started. Stop server should also close the lobby (so starting a local lobby is equivalent to starting a server and the tab serves as logging). Closing a lobby should also close the server."

- Host a party on Local: Host party starts the server, then opens the lobby on it. Open Local server is gone.
- The port moves from the Local server tab to the Host card, since the tab isn't there before the server runs. Same field as before: Server address, with this computer's address in front. A port in use is said in Play's status bar, and no lobby opens.
- Local server is in the sidebar only while the server runs. The tab keeps the log, the address, the copy buttons, who is connected and Stop. Start is gone.
- Stop closes the lobby, then the server, and goes to Play. Close lobby does the same from the lobby. Each still asks first when people are connected.
- A local lobby that ends by itself stops its server too.
- Back and Forward don't lead to the tab once the server is stopped.

Tests: `tests/ui/local-party-server.test.tsx`, and the older tests of the tab changed where they started the server on it.

Gameplay test: Play, Local, Host party. The lobby opens and Local server appears in the sidebar with a green dot. A browser joins. Close lobby: the browser says the party ended and Local server is gone. Again with Stop on the tab.
