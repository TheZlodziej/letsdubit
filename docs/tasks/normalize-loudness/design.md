# DUB-97: Normalize loudness stays checked

Jakub, 23 Dec: "normalize button does not check in singleplayer (maybe others too?) mode. Im on macos."

## Why it didn't

Turning Normalize loudness on needs the original voice to match: the line's original take, or `speech.wav`, the sound made when the lines are found. A project without either (a project file without `speech.wav`, lines typed in, or a video cut since) had nothing to go by, so the take stayed as recorded and the box went back to off without a word (DUB-64). It isn't about macOS. The host's Record in a party and the takes players send had the same cause; a player's own box did check.

## What happens now

- The sound is made from the project's video when it's missing and a take is normalized, once per project. It is kept as `speech.wav`, the same file finding the lines makes and uses.
- The box shows what you chose. Where a line has no original voice at all (a silent part, a video without sound), it stays checked and the take is as recorded.
- Making the sound can take a moment in a long video, so saving a take and Normalize loudness no longer run on the window's thread.

This replaces "the box goes back to off" in [match-loudness](../match-loudness/design.md).

Tests: `tests/contract/core_original.rs`, `tests/contract/core_take.rs`, `client/desktop/src-tauri/src/main.rs` (inline).

Gameplay test: open a project file without `speech.wav`, Dub alone, record a line, turn Normalize loudness off and on: it checks, and the take gets as loud as the original voice.
