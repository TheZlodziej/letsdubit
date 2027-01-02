# DUB-219: lost takes and lines editor screens

The screen changes U1 to U13 that Jakub accepted on 2 January 2027. Each has a picture on [Screen changes to accept](https://claude.ai/artifact/6CHdr4qain8yRaRPuXdgDm). He wants no questions where the answer is obvious: "starting without update should be locked not prompted with unnecessary dialog".

Built on DUB-218 (all fixes together) and on DUB-221, whose messages on a phone it uses.

## What the computers tell each other

The protocol's version is 4, so an older app is asked to update.

- Player to host, when it changes: how many takes are still on their way, and whether a line is being recorded (`PlayerTakes`).
- Player to host: a clip came but couldn't be kept (`ClipLost`), and "send me those again" (`WantClips`).
- Host to players: the id the project goes by in every copy of it, next to its name.

## Party

- **U1** End recording waits for every take that is on its way. The bar says whose, and the player's row says Sending…. Someone who lost the connection can be removed right in the table. Lines that nobody recorded don't lock it: it asks, as before.
- **U2** Start recording waits until everyone has the dubbed video. The bar says who doesn't and how much they have. There is no question.
- **U3** Closing the lobby or the app also says who doesn't have the dubbed video yet.
- **U4** A player can't edit or delete their copy of the game's project during the game, as the host can't. If they are editing another project when the recording starts, the app asks before it takes them to Record.
- **U5** When a player's disk is full, they and the host see it, and either can send the clips again.
- **U7** A take that ended because the app or page was left says so.
- **U8** After End recording the player reads who ended it, and that the last line is kept if one was being recorded. A cancelled game is said in the lobby. The host's question says who is recording right now.

## Desktop app and lines editor

- **U6** Closing the app asks while a project is being made, exported or edited.
- **U9** Unassigned lines are counted in Projects and in the editor's bar, where Show finds them. Not in the lobby.
- **U10** A damaged lines file shows a window instead of an empty editor.
- **U11** Add stops at 20 characters. A project that has more still opens and saves.
- **U12** Lines hidden by the search are dimmed on the timeline.
- **U13** With lines ticked, only those have the outline. With none ticked, the open line has it.

## Tests

`tests/contract/core_host.rs` and `core_player.rs` for what the computers tell each other, `tests/ui/lost-takes-screens.test.tsx` and `tests/ui/editor-screens.test.tsx` for the screens.

## Gameplay test

In the pull request.
