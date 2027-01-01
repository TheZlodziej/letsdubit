# DUB-208: Say when the dubbed video stops coming

Jakub, 1 Jan: "when failed to receive video nothing happened (host disconnected)"

The host loses connection while a player gets the dubbed video. Result kept its percentage, frozen, and said nothing. Once the server gave up on the host, the player was sent to the lobby, which said only "The party ended."

Clips aren't affected: they arrive in the lobby, whose status bar already says that the host lost connection.

- While the host is away, or the player's own connection is, Result says "Failed to get the dubbed video because Marek lost connection." in place of the percentage. Its status bar says that they're waited for, as the lobby's does, also before any of the video came. The notification gives the same reason.
- When the host comes back, the video is sent again from the start, as before. If they came back without it (the app was restarted), Result waits for the next export instead of showing the old percentage.
- When the party ends with the video half in, the lobby and the notification say "Failed to get the dubbed video because the party is over." as an error. Someone the host removed still reads that they were removed.
- A project file that was on its way when the party ended says that it failed too.
- All of it is the same in the app, in a browser and on a phone.

Tests: `tests/ui/video-stopped-coming.test.tsx`, and `a_half_sent_result_is_forgotten_when_the_host_comes_back_without_it` in `tests/contract/core_player.rs`.
