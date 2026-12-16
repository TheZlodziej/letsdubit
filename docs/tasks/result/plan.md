# Plan: DUB-14

1. Core: `GameMessage::Result { file_id, pieces, srt, vtt }`; `ResultStore` port; host `share_result` (to everyone there, again to whoever joins); player `with_result`, pieces counted in `PlayerView.result`, saved once whole. Clips and the result can arrive side by side.
2. Codec and views: the `result` message; `result: {got, of}` in the player's view.
3. Adapters: `ResultFolder` (`dubbed.mp4`, `.srt`, `.vtt`); the protocol's `Assembler::have`.
4. Desktop: after an export with the video, the host shares it when it is the party's project; the player keeps it in `<data>/result` (cleared on joining), `player_result`, `player_result_save`.
5. UI: `ResultScreen` (P5), Result in the player's sidebar once the video starts coming, "Sent to the players" on the host's Export.
