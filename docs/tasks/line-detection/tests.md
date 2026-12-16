# Tests: Find lines

| AC | Test |
| --- | --- |
| AC1 | tests/ui/find-lines.test.tsx "\"You should not be able to edit the project before the automatic detection completes\"…"; contract core_speech "a_new_project_finds_its_characters_and_lines_saves_them_and_is_ready", "a_video_where_nobody_speaks_is_ready_with_no_lines"; ffmpeg "speech_is_16khz_mono_wav_and_a_silent_video_says_so" |
| AC2 | find-lines.test.tsx "New project takes hints for finding lines and passes them on"; core_speech (hints reach the fakes) |
| AC3 | find-lines.test.tsx "a failure says why on the row and offers Try again"; core_speech "it_needs_the_model_and_the_playback_copy_and_a_stop_leaves_the_project_unfinished"; core work.rs "stop_tells_the_work_and_returns_at_once" |
| AC4 | find-lines.test.tsx "without the model, New project offers the download…", Settings "downloads the model with progress…"; core_speech "the_model_downloads_once_and_a_failed_file_is_fetched_again"; http-download "fetch_writes_the_body_and_reports_progress", "fetch_stops_when_asked", "unpack_uses_the_system_tar" |
| AC5 | core detect.rs: "each_voice_becomes_a_character_in_order_of_first_line", "a_pause_or_a_long_stretch_starts_a_new_line", "a_word_between_turns_goes_to_the_nearest_voice…", "lines_are_at_least_200_ms_and_inside_the_video", "punctuation_sticks_to_the_word_before"; whisper "tokens_join_into_words_that_end_where_the_next_starts" |
| AC6 | Gameplay test with the real models: results.md |
| AC7 | tests/architecture (unchanged rules); core wav.rs tests |

Regressions (Jakub, 14 Dec): whisper "does_not_use_the_broken_safe_abort_callback" ("Generic whisper error -6"); find-lines.test.tsx "\"Voice lines should not be generated in line edits\"…", "\"Remove AI labels … Why does it have status?\"…"; regressions.test.ts "No scroll in settings"; line-editor.test.tsx round 3 (empty states, no menu on the video).

The whisper and sherpa adapters are otherwise covered by the gameplay test: they need the 611 MB model.
