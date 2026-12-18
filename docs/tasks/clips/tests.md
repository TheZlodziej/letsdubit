# Tests: DUB-10

| Test | Covers |
| --- | --- |
| core_host: a_players_lines_are_wanted_once_they_have_a_part | which clips are wanted |
| a_clip_goes_to_that_player_only_announced_then_in_pieces | message then pieces, to that player, reassembles to the bytes |
| nothing_is_sent_to_someone_who_is_away_or_not_playing_that_line | away players and other characters' lines |
| a_player_who_comes_back_is_sent_everything_again | resend after rejoin |
| a_failed_clip_is_counted_and_not_wanted_until_the_part_changes | failures |
| core_player: three tests | saved only when complete; stray pieces and other senders ignored; same clip counts once |
| codec-json: a_clip_announcement_round_trips | JSON shape |
| ffmpeg: a_clip_is_the_span_asked_for_at_480p | real FFmpeg clip |
| project-folder: a_clip_and_its_line_are_kept_and_odd_ids_refused | files, and line ids that aren't plain |
| tests/ui/clips.test.tsx | project sent with the cast; Clips sent texts; Clips downloaded bar |
