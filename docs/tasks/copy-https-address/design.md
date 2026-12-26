# DUB-161: The app player's Copy gives https too

Found testing DUB-159 on the Mac: in a Local party an app player copied `ws://192.168.18.210:6868`, which no browser opens. The host and browser players copy `https://192.168.18.210:6868`.

- The app player's Copy gives the same https address. Pasted into Join a party in the app it joins the same server.
- An address with no port stays as it was joined: the app couldn't join its https form.

Tests: `tests/ui/local-party-address.test.tsx`.
