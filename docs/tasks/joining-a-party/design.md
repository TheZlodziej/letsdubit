# DUB-129: Joining a party

This batch is about joining: findings 15, 18, 20, 128, 174 and 177 of the tests of 24 December, as Jakub answered on 25 December.

## What happens

| Finding | Before | Now |
| --- | --- | --- |
| 15 | After Block on the browser's microphone question nothing says how to allow it | The line under the microphone says it: the icon next to the address, then Try again. Safari and Firefox have their own wording. In the browser only |
| 20 | The browser's Back shows the join form while you're still in the party | It stays in the lobby |
| 128 | A broken join link opens a blank page | Join a party opens with the code as it came, and "Failed to join the lobby. The code in the link is wrong. Ask the host for it." |
| 177 | After Join another party a reload offers the ended party's code | The code is cleared from the field and from the address (Jakub: "It should just clear the code if the part ends and someone presses Join another party") |
| 18 | Join party stays grey without a reason when the invite link is pasted as the code | The code is taken out of the link, or out of a message with it. A code that can't be right, or a link to a Local party, says so in the status bar |
| 174 | A player removed while away reads "Can't reach this server" when they join again | "The host removed you from the party." Joining once more works, as before |

18 and 174 are in the desktop app's Join a party too.

## Not done (Jakub, 25 Dec)

- 16: joining without a microphone. "It makes no sense."
- 176: refused names stay remembered. "maybe in another lobby refused name will be fine"
- 17: no line about the browser's warning. "Not needed."
- 157: "tomek and Tomek are different characters."

## How

- `useLobbyCode` keeps the typed code and what is wrong with it, for both Join a party forms. An unfinished code is an error only once the field is left.
- Joining makes the history forget the join form (`useBackNav`'s `forget`, as after a game).
- The relay already tells a removed player so when they come back. The player's session heard it only while in the party; now also while joining, as a refusal of its own (`removed`).
- The microphone port says which browser it's in (`browser`), none in the desktop app. Safari on the Mac has Microphone under the page menu's Website Settings ([Apple](https://support.apple.com/guide/safari/customize-settings-per-website-ibrw7f78f7fe/mac)), and WebKit's code asks again when a refused page asks from a click. Firefox keeps the block until its ✕ is pressed ([Mozilla](https://support.mozilla.org/en-US/kb/how-manage-your-camera-and-microphone-permissions)). Not tried in either browser. Apple's iPhone guide wasn't readable, so Website Settings there comes from other sites.

Tests: `tests/ui/joining-a-party.test.tsx`, `tests/contract/core_player.rs`.
