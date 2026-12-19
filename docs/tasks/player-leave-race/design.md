# DUB-45: A player who leaves is never shown as away

Jakub, 19 Dec: fix the macOS test failure where the host still listed a player who had left (`runtime_lobby` › `a_player_who_leaves_frees_the_name`, seen on PR 9).

## What happens

A player's Leave can be lost in the relay, so the host shows them as away (greyed out) instead of removing them, and their name stays taken.

Found by running the test 600 times on a macOS runner with tracing: it failed 29 times, always in this order.

1. The player sends Leave and closes the connection. The player's connection task reads Leave, puts it in the hub's inbox, sees the close, puts Closed in the inbox and ends, dropping its outbox.
2. Before the hub gets to Leave, it handles a frame the host sent just before: the lobby update for all players.
3. Sending it to the player fails because the outbox is gone. The hub treats every failed send as "too slow, drop them" and calls `on_disconnect`: the player becomes away and stops being a member.
4. The hub then reads Leave, but the connection is no longer a member, so Leave does nothing. The host never hears PeerLeft.

It shows on macOS because there the player's task more often finishes before the hub catches up. It can happen on any system and on the live relay.

## The fix

In the relay's hub loop, a send that fails because the outbox is **full** still drops the connection (the client is too slow). A send that fails because the outbox is **closed** only forgets the outbox: the connection has hung up, and its last frames and its Closed event are already in the inbox, so they decide whether the player left or dropped.

No change to the protocol, the clients or the UI.
