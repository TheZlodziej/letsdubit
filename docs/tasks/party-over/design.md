# DUB-115: A party that ends lets its players go

Jakub, 24 Dec: "Start fixing serious ones". Two findings from the UX and clarity tests of 24 December.

## Why

- When a party ended during a game, browser players stayed on Result, "Waiting for the host to export", and waited forever.
- After a finished game, a friend who joined the next party from the app landed on that same page. The host then waited for them to come back to the lobby and couldn't start.
- The same happened to a player who left a running game and joined another party.

All have one cause. A player's game counts as over from the end of recording until the next one starts, and then they wait on Result. The party ending looked like the end of recording, and the next party still remembered the last one's game.

## What happens

- A game is only over, with a result to wait for, while the player is in its party. When the party ends, or they leave it, it's forgotten.
- When a party ends before the whole dubbed video is in, players in the browser and in the app go to the lobby, which says "The party ended." and offers Join another party.
- When the whole video is in already, Result stays, in the app too (it went blank there): they can finish watching it and download it. Back to lobby leads to "The party ended." A project file that isn't in yet is no longer offered, because the host can't send it.
- The next party starts in its lobby.

## Where

`useGameOver` takes the player's view and decides all of this for both apps; `App.tsx` only moves between screens.

Tests: `tests/ui/party-over.test.tsx`.
