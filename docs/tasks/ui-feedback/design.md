# UI feedback after DUB-5

Who: Jakub (host) after trying DUB-5. His notes win over the canvas where they differ; the canvas is not updated here.

## Changes

1. Settings get a Microphone group: device picker with a live level meter. The choice is kept and used on Join and in the lobby.
2. Empty states ("No projects yet" and the like) are centred and greyed out (opacity).
3. Join a party uses the app's normal layout (sidebar, panel header, form, footer) instead of the full-window split screen, on desktop and in the browser. One screen: code, name, microphone.
4. The browser's mic meter moves (the audio context starts suspended in browsers until the page is used; it is resumed).
5. Host a party is its own sidebar tab under Library, with a page that starts the party; it leaves the Projects toolbar.
6. Lobby (host and player): cast on the left, lobby information (code, people) in a right side panel.
7. People lose the status column. Connected people have a green dot; disconnected ones a hollow dot and grey name.
8. The host can remove a player (Remove button on each player row). The player sees "The host removed you from the party."; the name is free again.
9. The printed join URL under the code goes. Copy link stays, renamed "Copy browser link" with a tooltip saying it is for players joining from a browser.

## Non-goals

Updating the design canvas; Test mic and Hear myself (DUB-11).
