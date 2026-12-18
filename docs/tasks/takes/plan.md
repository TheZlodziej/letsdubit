# Plan: DUB-12

1. Core (done in the test commit's partner): `GameMessage::Take`, `TakeSink` port, `PlayerSession::send_take`, `HostSession::{start_recording, set_kept, with_takes}`, `recording` and kept counts in the views.
2. Codec: `Take` message, `recording`, `kept` (left out when false or zero, so old frames still read).
3. Desktop: `host_start_recording`; the host's `TakeSink` decodes the WAV and saves and keeps the take in the party's project; `take_keep` updates the host's own count; `player_clips` lists `<data>/clips`; `player_send_take` takes raw samples like `take_save`.
4. UI: Start recording with players (every part given, every clip sent); Progress page (H5) under Record; the player's Record plays each line from its clip (`PartyTakes` keeps takes in memory and sends kept ones); Kept column on the player's cast.
