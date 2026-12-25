# DUB-131: New nicknames in Progress

Jakub, 25 Dec: "I cahnged my nickname in lobby but it did not show in progress screen". Finding 175 of the tests of 24 December.

## What happens

| Who | Before | Now |
| --- | --- | --- |
| The host | Progress says the name from Settings, "Jakub (you)", whatever the lobby says | It says the name from the lobby, as the players' Progress does |
| A player, in the app or a browser | A name still being typed when the host starts recording is lost, without a word | It goes to the party as if the field was left. A name that is empty or not allowed doesn't |

A player's name sent before the start already showed on every Progress. Result and the export take their names from the party's own cast since DUB-127, so a host's new name is right there too.

## How

- `SessionScreen` gets the party's name for the host; the one in Settings is only for a view without one.
- `NameField` sends what is typed when it goes away, unless it was sent already.
- A player's session finds its own characters by the name the host's lobby has for it. Before, a lobby sent just before the host heard the new name looked like the characters were taken away, and the player's clips were deleted. The host didn't send them again.

A new name in a party is for that party: Settings keeps its own, as before.

Tests: `tests/ui/new-nicknames.test.tsx`, `tests/contract/core_player.rs`.
