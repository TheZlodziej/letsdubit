# DUB-212: Local server during a game, and a status bar that stays

Jakub, 1 Jan, on bug B53 ("In a Local game, the Local server button only offers to cancel the game"): "the page is also missing status bar and it shos when you clear logs for example...". Accepted from the pictures on 2 Jan: "Both, bar on every page".

- **Local server opens during a game.** The host sees the address, the log and who is connected, and the game goes on ([during-a-game.png](during-a-game.png)). Record in the sidebar, or Back, leads to Progress again.
- From Local server, going anywhere that ends the game (Play, Projects, Library, Settings) asks "Cancel the game?", as it does on Progress.
- Stop there asks as before, and says that the game's takes are lost.
- **The status bar is always there**, empty when there is nothing to say ([status-bar.png](status-bar.png)). Before, it was hidden without a message on Local server, Play, Projects and Library, so the page jumped when one came and went (since DUB-81).

Tests: `tests/ui/local-server-in-game.test.tsx`, `tests/ui/redesign-rules.test.tsx`.
