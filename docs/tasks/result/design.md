# DUB-14: Share the result with every player, Watch the result

Once the host exports the dubbed video, everyone in the party gets it and can watch it (canvas: Result, P5).

## What people see

- Host: Export as before (DUB-13). When the dubbed video was included, it goes to every player in the party; the footer adds "Sent to the players".
- Player: Result in the sidebar turns on when the video starts coming. Watch the result shows "Getting the dubbed video n%" until it is in, then:
  - the video with the subtitles on;
  - **Download**: Dubbed video (MP4, size) and Subtitles (SRT, size). Download saves a copy in `Videos/Let's dub it!` and says where, with Show folder;
  - **Cast**: each character and who played it;
  - footer: "Finished", Back to lobby.
- Someone who joins (or comes back) after the export gets the video too.

## How

- `GameMessage::Result { file_id, srt, vtt }`: announced to each player, then the video in pieces (like clips).
- Host: `share_result(video, srt, vtt)` keeps it and sends it to everyone there; `PeerJoined` sends it again to that player.
- Player: `with_result(ResultStore)`; the view shows `result: Option<(got, of)>` pieces; when all are in, the store saves `dubbed.mp4`, `dubbed.srt`, `dubbed.vtt`.
- Desktop: after an export with the video, the host shares it when the export is the party's project. Player: `<data>/result/`, `player_result`, `player_result_save(what)`, `player_result_show(path)`.
- UI: `PlayerPort.result/saveResult/showFile`; `ResultScreen`.

## Not now

"Your recordings" as a ZIP (the player's takes are kept only in memory), browser players downloading (DUB-18's web player gets it later), resuming a half-received video.
