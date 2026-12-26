# DUB-193: Removed, not left, and who finished

Jakub, 26 Dec: "when kicking someone from lobby, the notification shouldnt say that that person left but was kicked".

"Ola left." becomes **"Ola was removed from the party."** (Polish: "Usunięto Ola z pokoju.") when the host removed them, with the word the app has for it: Remove player. It's the same for the host and the other players, in Online and Local parties, and for Remove in the Local server's list. The person removed still reads "The host removed you from the party."

If they had a character, the host's notification no longer says "Ola left, so Tom keeps the original voice.": the question before removing said that already.

The server tells the host only that someone is gone. The host's session remembers who it removed and tells the players in a message of its own, `removed`, before the lobby without them. An older app skips that message, and still says "left".

## Finished, not started

Jakub, 26 Dec: "the notification when starting the game is kind of useless. maybe when someone finishes recording their lines you can post a notification that they finished but i dont see a reason to post notification they they started doing something".

- "Jakub started recording." is gone; Progress opens by itself anyway. It was the only notification about something that started.
- **"Ola finished recording their lines."** (Polish: "Ola ma już wszystko nagrane.") comes once the last of someone's lines has a take, for the host and every player but Ola. Its button opens Progress. On Progress, whose table shows it, it's only in the bell's list, as with other notifications about the screen you're on.
- The host hears about the last person as "Everyone is done.", which was there already.

Tests: `everyone_hears_who_was_removed_and_not_who_left` in `tests/contract/core_host.rs`, and in `tests/ui`: `notifications`, `party-messages` and `missing-buttons`.
