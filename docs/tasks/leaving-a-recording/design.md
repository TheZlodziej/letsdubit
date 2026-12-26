# DUB-156: leaving a recording

Jakub, 26 Dec: "in multiplayer, there should also be a button that goes back to progress screen next to finish early one. Also, you can now go to result screen before you finish recording. it should also ask first and say that the game is gonna end [...] or we can completely block/hide irrelevant buttons (like lobby and result during recording etc.)"

- **Progress on Record.** In a party, next to Finish early for the host, and on its own for players, also in the browser. It only changes the page: the game goes on, and a take not kept yet is kept, as when leaving by the sidebar.
- **Result only once the recording has ended.** It isn't in the sidebar while a party or a game alone is recorded, and nothing else leads there. Exporting could end a recording before (DUB-119); End recording and Finish early are the ways now. The Result of a game not exported yet stays reachable as before (DUB-148).
- **Lobby stays** for the host: its question is the way to cancel a game. It says "The game ends and its takes are lost.", and who goes back to the lobby. The same for a game alone.
- **Leave party in a player's lobby** asks while the party records, with the words of the other ways to leave. It left at once before.

Tests: `tests/ui/leaving-a-recording.test.tsx`.
