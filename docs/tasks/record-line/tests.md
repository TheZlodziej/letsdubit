# Tests: Record a line

The new modules are stubs (`todo!`/`throw`, a blank RecordScreen) so every test compiles and fails on its own.

| AC | Tests | Level |
| --- | --- | --- |
| AC1 | record-line.test.tsx "Dub alone" (on with lines, opens Record in time order, first undone line picked; off with "Find or add lines first"); core_take "every_line_is_listed_in_time_order_with_nothing_recorded"; record-cue "opens on the first line without a kept take" | Component, contract, unit |
| AC2 | record-cue "plays 3 s before the line…", "starts at 0:00…", "counts 3, 2, 1…"; record-line "Record" (pre-roll, countdown, REC, R key, short pre-roll, original quieter) | Unit, component |
| AC3 | record-line "Auto-stop"; core_take "a_recording_is_saved_as_a_wav_where_it_started_and_not_kept_yet", "wav_round_trip_keeps_rate_and_samples" | Component, contract |
| AC4 | record-line "Stop during the countdown or the recording keeps nothing" | Component |
| AC5 | record-line "Preview" (take plays at its place, original quieter, Space) | Component |
| AC6 | record-line "Take start" (buttons, , and . keys, Reset, amber when moved, Preview uses the offset); core_take "a_take_moves_by_its_offset_up_to_two_seconds" | Component, contract |
| AC7 | record-line "Retake"; core_take "a_retake_replaces_the_old_one" | Component, contract |
| AC8 | record-line "Next line" (keep, tick, count, next undone line; Finish on the last); record-cue "goes to the next line still to do…" | Component, unit |
| AC9 | record-line "Leave for later"; core_take "keeping_ticks_the_line_and_removes_its_later_flag" | Component, contract |
| AC10 | core_take "everything_is_read_back_from_the_store"; project-folder "keeps_takes_and_their_recordings_beside_the_project" (real files); record-line "Coming back" | Contract, adapter, component |
| AC11 | record-line "Mic blocked or missing" (blocked and missing) | Component |
| AC12 | core_take "a_moved_line_asks_for_a_new_take_and_a_deleted_one_loses_its_take"; record-line "Lines changed after their take" | Contract, component |
| AC13 | Design check against P3 Record, dubbing alone (canvas) in the desktop app: gameplay test GP3 | Manual with screenshots |

Jakub, 16 Dec afternoon ("Your lines should be on the right"): record-line "Layout"; canvas P3 Record changed the same way.

Also: record-line "Couldn't save the take"; core_take "keeping_or_moving_needs_a_take_and_a_line"; projects.test.tsx lobby test now expects Dub alone on (it said recording isn't built yet).

Checked in my copy of the app (16 Dec, fake mic): Three voices, Dub alone, R on line 1 (0:01.3): countdown, REC, auto-stop at 0:05.0; the take (3.66 s, started at 0:01.301) plays back; +0.10 s, Enter kept it, "1 of 10 kept"; after a restart the tick, the recorded line 2 and the +0.10 s were still there, and it opened on line 2. Your lines sits right of the video (rec-recording.png, rec-recorded.png). All 377 UI tests and the Rust tests pass.
