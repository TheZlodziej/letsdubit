# DUB-159: A Local party's address for its players

Jakub, 26 Dec: "local screen also needs the ip address (web app)". A browser player's lobby had an empty space where an online party shows its code.

- A player's lobby in a Local party shows the address they joined by, in the look of the host's: `192.168.1.20:6767`, copied by a click on it or by the same Copy button. It is the one address known to work for others on that network.
- From the web app the copy is `https://192.168.1.20:6767`, which opens in a browser and joins from the app, as the host's copy. The app copies the address it joined by, and has the Copy button now too.
- An address only this computer can use (localhost, 127.0.0.1) isn't shown.
- Online parties stay as they are.

Tests: `tests/ui/local-party-address.test.tsx`.
