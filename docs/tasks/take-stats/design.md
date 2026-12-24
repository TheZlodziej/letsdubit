# DUB-36: Take stats at the end

Jakub, 17 Dec 23:54: "you can store metadata and display it at the end (fun stats like who did how many takes for each character etc.)".

## Change

- Every recording counts as a take. A player's kept take tells the host how many takes that line took (`Take.tries`). The host counts its own takes as it saves them.
- The host adds the takes up per character for the lobby (`Role.takes`, `Cast.takes`). They start from zero with each new game.
- The host's Export and the player's Result show a Takes table, listing each character, who played it, and its kept lines and takes. (A line naming who recorded the most takes went with DUB-120.)
