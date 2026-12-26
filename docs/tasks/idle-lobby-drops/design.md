# DUB-194: Players stay connected in an idle lobby

Jakub, 26 Dec: "when I was idle in the lobby some people were occasionally disconnecting and connecting". It was an Online party, and the players were on the website.

- Cause: the website said "ping" every 10 s from an interval. In a tab that is hidden for a while, Chrome runs intervals, and timers that start each other, once a minute. The relay drops who is silent for 30 s, and the page gives up on the relay after 30 s too. The page then connects again, so the player went away and came back, over and over.
- Seen in Chromium with the website's own connection code and the relay: a hidden tab dropped and came back, with nothing wrong on the network.
- Fix: the relay's answer starts the wait for the next ping (`client/ui/src/adapters/keepAlive.ts`). Chrome doesn't slow a timer that a message started. The party and the server's status share it.
- The relay, the protocol and the desktop app's own connection stay as they are.
- Not covered: a phone that is locked, or a browser that freezes the tab, stops the page altogether. That player is away until they come back.

Test: `tests/ui/idle-lobby-drops.test.ts`.
