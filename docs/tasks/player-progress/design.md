# DUB-38: Players see Progress, Back from dubbing, clean games

Jakub, 18 Dec 12:52:

1. "The players do not see progress screen (they should be, and should also start in it)". When recording starts a player lands on Progress, the same table the host has, without End recording. Record your lines opens Record. The table is one component, `ProgressTable`, used by both.
2. "You cannot go back to progress screen from dubbing". Progress (`record`) and dubbing your lines (`dub`) are two views, so the title bar's Back goes from one to the other, for host and players. Finish also goes to Progress. A player's takes live as long as the game, not as long as the Record screen, so going back and forth loses nothing.
3. "I went back to lobby without exporting and changed player's assignment but the old lines stayed". A player kept every clip they were ever sent.
   - The player drops the clips of characters they no longer play (`ClipStore::remove`).
   - The host forgets what it sent when a character moves on, so giving it back sends it again.
   - Same cause: picking another project in the same lobby. Found lines are named l1, l2… in every project, so the second project's clips were taken as already sent. Another project now starts with nobody cast and nothing sent.
4. "History for game (back arrow) should be erased after game ends". When a party's recording ends, Back no longer leads into it. Dubbing alone keeps Back from Export to Record, as that is the only way to redo a line.
5. "is multiple file downloading possible?" A question, answered in the thread.
6. Record again: counter-clockwise icon, in a square button.

Also: a short connection drop no longer throws a browser player from recording to Result.
