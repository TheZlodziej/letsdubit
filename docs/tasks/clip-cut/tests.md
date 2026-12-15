# Tests: Keep only parts of the video

| AC | Test |
| --- | --- |
| AC1 | clip-cut.test.tsx "you should be able to select start/end time when importing video from a file", "a file imported whole passes no part"; contract core_project "a_file_imported_with_from_and_to_plays_just_that_part" |
| AC2 | clip-cut.test.tsx "change start/end of the clip in lines editor…", "Clip waits for unsaved changes"; core clip.rs "parts_are_put_in_order_joined_when_they_overlap_and_kept_inside_the_video" |
| AC3 | ffmpeg "keeps_only_the_parts_asked_for_one_after_another" (real FFmpeg); contract core_project "recut_makes_a_new_copy_of_the_parts_and_moves_the_lines" |
| AC4 | core clip.rs "cutting_moves_lines_with_the_video_ends_them_at_a_cut_and_drops_cut_out_ones", "playback_time_and_whole_video_time_map_both_ways" |
| AC5 | clip-cut.test.tsx "a cut project opens Clip with its parts…"; project-folder "a_cut_project_keeps_its_parts"; core_project recut back to the whole video |
| AC6 | tests/architecture (unchanged rules) |

Checked in my copy of the app (15 Dec): "Three voices" (0:47, 11 lines) kept 0:00–0:10 and 0:20–0:47 → 0:37, 10 lines, the one inside the cut removed, the rest moved back 10 s (clip-dialog.png). A real file imported with From 0:10 To 0:20 became a 0:10 project (import-from-to.png).

Timeline cutting (Jakub, 15 Dec evening): clip-cut.test.tsx "Cutting on the timeline"; checked in my app with a real mouse drag: 0:02–0:06 cut from a 0:10 project left 0:06 (timeline-cut.png).

Round 2 (Jakub, 15 Dec evening): cuts are made on Save after asking, in place; the preview skips them; lines in them show red (shortened ones amber). clip-cut.test.tsx "Cutting, round 2"; checked in my app: 0:04–0:08 of Three voices skipped in the preview, then cut on Save (0:37 → 0:33) with the editor open (save-asks.png).
