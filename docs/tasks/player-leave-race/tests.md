# DUB-45 tests

| Test | Where | Fails without the fix |
| --- | --- | --- |
| `a_leave_read_after_a_failed_send_still_counts`: Ola's outbox is closed, the host sends to all players, then Ola's Leave and Closed arrive. The host gets PeerLeft, not PeerAway. | `server/relay/src/lib.rs` (inline) | Yes: the host gets `PeerAway { peer: 1 }` |
| `a_player_who_leaves_frees_the_name` (existing, end to end over WebSockets) | `tests/integration/runtime_lobby.rs` | Only sometimes (29 of 600 runs on macOS) |

No gameplay test: nothing on screen changes beyond a player who leaves now disappearing from the host's list every time.
