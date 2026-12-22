# DUB-85: Ask before removing a player from the party

Jakub, 22 Dec: "confirmation before kicking someone out of party".

The cross by a player in the host's People list removed them at once. It now asks first, in the app's own question window (`ConfirmDialog`, `warn` like Close the lobby):

- Title: "Remove Ola from the party?", the words the cross already has on hover. A long name is cut, never the words.
- Text: "Ola will have to join again to come back." When they play someone: "Ola's characters go back to the original voice."
- Buttons: Cancel (focused, so Enter by accident removes nobody) and a red Remove player. Escape and Close cancel too.
- It names who it removes by their place in the party, not by name: a rename while it's open shows, and if they leave by themselves the question goes away.

Only `LobbyScreen` changes; the host session and the relay remove a player as before. Tests: `tests/ui/confirm-kick.test.tsx`, and `ui-feedback.test.tsx` answers the question.
