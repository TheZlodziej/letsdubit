# Tests: DUB-12

- Core (`client/core`): a player's take reaches the host's sink only for lines it plays; kept counts per character; recording shared with players; takes only while joined.
- Codec: a take and progress round-trip; old frames without `recording` or `kept` still read.
- UI (`tests/ui/takes.test.tsx`): Start recording off until parts and clips are done, with why; Progress rows with player and kept; the player's Record opens once recording starts and plays the line's clip; a kept take goes to the host at its moved start; Kept column on the player's cast.
