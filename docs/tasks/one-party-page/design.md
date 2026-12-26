# DUB-158: the sidebar has only the party's page that matters

Jakub, 26 Dec: "the player should only see relevant screens so when in lobby show lobby only, when in record (progress/dub) show only record, when in results show only results. You can also keep all 3 and make them disabled in the same way."

The first of the two, for the host and the players. This replaces DUB-156's Lobby during a recording.

- **Lobby** before a game, **Record** while one is recorded (Progress and your own lines), **Result** once the recording has ended.
- **The host** has Result until Back to lobby ends the game, also while they look into the lobby, so a game that isn't exported can always be found again (DUB-148).
- **A player** in the lobby after a game has Lobby. From any other page the finished video is still there as Result; from the lobby, Back leads to it.
- **Singleplayer** has only Result, as before, once its recording has ended.
- **Play leads to the lobby** of the party you're in, as before. During a recording it asks the host "Cancel the game?" and a player "Leave the party?", as every other page does. It's marked while you look into the lobby and the sidebar has another page.
- The heading over the Result of a party that ended says Party, not Singleplayer.

Tests: `tests/ui/one-party-page.test.tsx`.
