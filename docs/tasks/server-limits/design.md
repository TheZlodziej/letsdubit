# DUB-196: The server limits what one network can take

Jakub, 27 Dec: "I want to be as independent from claudflare as possible so add the limits to the server if possible. Add
other checks. you can also limit projects names and players name to some allowed set of characters. Limit games and
connections from one ip […]. Guessing code is fine. A game should also automatically close if it doesnt start in 10-15
mins […] even after playing a game when sitting in lobby […]. Notify players about it too." And: "if the relay blocks to
8 people per game it should also be limited to that in GUI."

**What the online server limits**

| What | Limit | Then |
| --- | --- | --- |
| Lobbies from one address | 4 | The host reads why, and to try later |
| Connections from one address | 32 (four full parties) | The player or host reads why |
| New connections from one address | 60 at once, then 1 a second | It hangs up |
| Traffic from one address | 64 MB at once, then 4 MB a second; a message counts as 1 KB at least | It reads slower; nothing is lost |
| All lobbies | 200 | The host reads that the server is full |
| All connections | 1000 | It hangs up |
| Saying hello | 10 s | It hangs up |
| Memory of the server's container | 1 GB | Docker starts it again |

An address is an IPv4 address, or an IPv6 /64: one home gets a whole /64. Fingerprinting isn't used: a script makes a
new one for each try. Wrong codes aren't limited (Jakub).

**Whose address it is.** Behind a proxy every player comes from the proxy, so the address is in a header the proxy adds.
`LETSDUBIT_RELAY_IP_HEADER` names it: `CF-Connecting-IP` behind the tunnel, `X-Forwarded-For` behind our Caddy. It counts
only on a connection from a private address, as the proxy's is; anyone else could write what they like in it. Without a
known address only the limits for everyone apply, so a wrong setting never locks all players out together.

**A lobby that waits**

- An online lobby whose host hasn't started a game for 15 minutes closes. The time starts when the lobby opens, and again
  when the host comes back to it after a game.
- It doesn't run while the host is on Progress, Record or Result, while the dubbed video is being made, or while the
  players are still getting it.
- The time left is in the corner of the Party panel, for host and players, yellow in the last 5 minutes. Hover, a tap or
  the keyboard says that the lobby closes unless a game starts (Jakub, 27 Dec: "a lobby should have lobby timer somewhere
  in a corner. when you hover over it it should warn you that its gonna end if you dont start a game"). The server sends
  the time left when it starts and every minute, so all the timers agree.
- Host and players get a notification 5 minutes and 1 minute before, and it stays in the lobby's status bar. When it
  closes, they read why.
- The server decides, as it can't trust an app to. The host's app says when it waits (`Idle`). An older app doesn't, so
  its lobby stays as it was.
- A Local party has none of these limits: its server is the host's own computer.

**Names of players and projects**

- Letters of any language (so also ą, ę, ł), numbers, spaces and `- _ . , : ; ! ? ' " & ( ) [ ] + # % @ /`.
- No emoji, symbols, or characters nobody sees (they can turn a name around or make two look the same).
- The app checks while you type; the server checks players' names too. The server never sees a project's name.
- A name made from a file or a video's title leaves out what isn't allowed. Projects that exist keep their names.
- The server cuts a host's name to 24 characters instead of refusing it, as older apps can't say why.

**8 people**

- The lobby shows "3 / 8", for the host and the players. Full, the status bar says so to the host. Singleplayer doesn't.

**Older apps and servers.** What is new in the protocol is only added, so apps and servers of both versions go on
together, as with DUB-157.

**What a server can't do.** An attack that fills the internet connection itself has to be stopped before it gets there.
