# DUB-75: Simpler, shared and faster code

Jakub, 22 Dec 02:09: "okay merge that to dev and lets do the same but look for simplification, reusability and speedups
in algorithms".

`refactor/DUB-75-simplify` starts from the prerelease that went to dev (DUB-70). Three branches start from it and merge
back into it:

| Key | What changes | Branch |
| --- | --- | --- |
| DUB-76 | Code written more than once becomes one function | refactor/DUB-76-shared-code |
| DUB-77 | Faster algorithms: voices, files sent to players, project files | perf/DUB-77-faster-algorithms |
| DUB-78 | The editor draws only what changed while the video plays | perf/DUB-78-editor-redraws |

No feature changes and no new libraries. A speedup is measured before and after, and a test compares its result with the
plain way of doing it. What makes no difference anyone would notice stays simple.
