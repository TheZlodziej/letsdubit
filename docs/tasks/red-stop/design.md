# DUB-176: Stop is red while an export runs

Jakub, 26 Dec, on the test app: "when it switches to stop button it should be daner/red button (because it's not desired action)".

On Result, Stop is the red button (`btn danger`, as Stop on Local server), for a first export and for Export again. This replaces the purple and the plain Stop of DUB-174. Export keeps its rule: primary until a first export is done, then plain. Size and place stay.

Test: `tests/ui/missing-buttons.test.tsx`.
