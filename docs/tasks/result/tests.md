# Tests: DUB-14

- Core host (`tests/contract/core_host.rs`): the result goes to every player there (not to one who is away); someone who joins later gets it; nothing is sent before there is a party.
- Core player (`tests/contract/core_player.rs`): pieces counted from the announcement on and saved once whole with the subtitles; clips and the result side by side.
- Codec: the result round-trips. Adapter: `ResultFolder` keeps the three files.
- UI (`tests/ui/result.test.tsx`): Result turns on and shows progress; the video plays with the subtitles track on, downloads and cast listed, Back to lobby; Download saves and offers Show folder; the host's Export says "Sent to the players" only when the dubbed video was included.
