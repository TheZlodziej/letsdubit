# DUB-137: the bottom bar no longer redraws for nothing

Found on 25 Dec while trying a party in the Linux app: during the countdown in Record the console said "Maximum update depth exceeded". Nothing looked or sounded wrong.

The bar measures after each draw whether its messages fit, and set the answer again each time, also when it was the same. Record draws every frame, so React counted dozens of updates in a row; three takes had about 1,600. Now the answer is set only when it changes: a take has about 4.

Test: `tests/ui/status-bar-updates.test.tsx`.
