# DUB-220: joining and party screens

The screen changes Jakub accepted on 2 January: U14 to U25, U27 and U29 to U33. U26 and U28 are rejected. The final pictures and texts: https://claude.ai/artifact/6CHdr4qain8yRaRPuXdgDm. Messages on a phone are DUB-221's: on top of the video, each with a close button.

## When the app starts after a crash

- **U14** Without internet the party isn't forgotten: a notification says it may still be open, and the app asks the server again until it answers. Then "Open your party again?" comes.
- **U22** Escape on that question leaves a notification with who waits and **Open again**. It stays until the party is opened or a new one is hosted, which closes the old one.

## In the lobby

- **U15** The host went back without exporting: players land in the lobby, and the status bar says there is no video.
- **U16** A page loaded again during the export says what comes: "Waiting for Ola to export. The video comes here."
- **U20** Loaded again while the host is away: "The project and the cast come back with Ola.", with everyone in People. The server says who the host and the others are.
- **U21** Why the party ended: the connection to the server was lost, the host closed it, or the host lost connection for too long. A server that stops still sends what is on its way, so a player who is getting the video hears it too.
- **U24** The project file goes on downloading in the lobby and is saved there. When it stops, the reason and **Try again**.
- **U31** Joined from another tab or device: the first one says so, with **Use this one**.

## During a recording

- **U17** Who left stays in Progress as "Max (left)", Left. Their lines count in the total. Nobody waits for them.
- **U19** A player's own takes count once they are kept, as in Record. "Sending…" while the host doesn't have them all.
- **U23** Record says that the connection is lost, that the host is away and that the host's disk is full.
- **U25** Progress says to the host who they wait for first. Result counts only lines of characters that someone dubs. "Everyone is done." doesn't pop up over Progress.
- **U30** A take the host couldn't save is named, with **Open line**. The message goes once that take is saved, or with the game.

## On Result

- **U18** When the video couldn't be sent: why, and **Send again**, which doesn't export again. Players read that the host failed to send it.
- **U27** The host is back in the lobby: a message that stays, and **Back to lobby** as the main button. On a phone only when there is no video to download, or after it was downloaded.
- **U32** The host exports again: "Ola is exporting again. The new video comes here."

## Joining

- **U29** A Local party the website can't reach: check the address, or open it and accept the warning.
- **U33** "The party is full."

## Decided here

- U15's picture is the lobby and U27's phone picture is Result for the same moment. Both are followed: in a wide window players land in the lobby, and a phone stays on Result, which says the same and has Back to lobby as its big button.
- The server closes a party whose host is away for 5 minutes. That isn't the host closing it, so it says "The party ended because Ola lost connection."
- A host who goes back after the video couldn't be sent doesn't send it again: the lobby says "Ola exported the video, but failed to send it."
- A browser doesn't say whether a download was saved (DUB-120). For the phone's big button, pressing Download counts.
