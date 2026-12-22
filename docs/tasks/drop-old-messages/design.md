# DUB-72: Drop support for messages from older versions

Part of [DUB-70](../prerelease-1.0.0/design.md). Everyone in a party runs 1.0.0, and the app's page and its Rust side
always ship together, so neither has to guess what the other left out.

## What goes

1. Party messages: every field is always sent and always read. A `lobby_state`, `player_status` or `take` without one is
   not a message, instead of getting a value filled in.
2. Page calls: a take without its count or its Normalize loudness, a profile without a browser link base and an export
   without its mutes are errors, instead of getting a value filled in.

## What it does

An app from before 1.0.0 in a party with a 1.0.0 one can't be understood. DUB-74 makes it say so.
