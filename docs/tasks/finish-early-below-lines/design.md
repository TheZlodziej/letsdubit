# DUB-134: Finish early below the lines

Jakub, 25 Dec: "The finish early button should be moved to the end of the lines list. It should be always visible for host and should warn if there are still lines to record."

## Now

- Finish early is under the list in Record, not in the bottom bar. Only the lines scroll, so it stays in view.
- It's there alone and for a party's host, also when every line has a take. While you record or preview it's off, so it doesn't move or disappear. A player in a party doesn't have it.
- Notifications in the corner stay above it in Record; at their old place they covered it.
- With lines missing it asks first and says how many. With none missing it goes on at once, as End recording does.
- Esc still opens the question, now for a party's host too. With nothing to ask, Esc does nothing and the button doesn't show it.

## In a party

- It does what End recording on Progress does: recording ends for everyone and Result opens. The question is that button's own, "End recording?", and starts with "Finishing early ends the recording for everyone."
- It counts the lines players have no kept take for, and the host's own lines without a take. The host's takes not kept yet aren't missing: they are kept first, as when dubbing alone.
- Finish and Back in the host's Record still go to Progress.

This replaces "Party Record has no Finish early" of DUB-43 for the host (finding 44 of 24 Dec). Of finding 45 (wrong counts of missing lines) only this button's count is covered; Progress is unchanged.

Tests: `tests/ui/finish-early.test.tsx`, `tests/ui/redesign-rules.test.tsx`.
