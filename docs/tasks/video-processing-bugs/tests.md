# Tests: Bugs in finding characters and lines (DUB-215)

Each was checked to fail with its fix taken out, the ones of the adapters aside.

| AC | Test |
| --- | --- |
| AC1 | detect `one_sentence_over_and_over_in_no_time_is_heard_again_from_pause_to_pause`, `text_far_from_every_voice_is_not_a_line`, `marks_alone_are_no_line`; whisper `a_stretch_heard_again_replaces_only_itself` |
| AC2 | detect `a_short_reply_goes_to_who_it_clearly_sounds_like`, `a_dash_before_a_sentence_starts_a_line_and_is_left_out`, `without_any_marks_a_pause_ends_a_sentence`, `a_voice_that_changes_at_a_pause_ends_a_sentence_whisper_did_not`, `a_shortened_word_keeps_the_sentence_with_who_started_it` |
| AC3 | whisper `each_letter_of_a_language_without_spaces_is_a_word_with_its_marks`; detect `a_language_without_spaces_is_written_without_them_and_split_where_sentences_end`, `a_word_that_starts_with_a_mark_keeps_its_space` |
| AC4 | detect `a_number_of_people_never_splits_one_who_talks_a_lot_before_two_who_differ` |
| AC5 | detect `the_room_goes_0_3_s_into_somebody_elses_speech_and_starts_where_the_voice_ends`; contract `found_lines_get_a_second_more_on_each_side` |
| AC6 | detect `a_word_ends_where_its_voice_does_and_starts_where_it_does`, `two_lines_of_one_person_part_at_the_pause_between_them` |
| AC7 | detect `an_unfinished_sentence_goes_on_after_a_short_pause_unless_somebody_else_spoke` |
| AC8 | detect `a_line_never_has_more_letters_than_the_editor_saves` |
| AC9 | contract `finding_no_lines_again_keeps_the_old_ones` |
| AC10 | contract `the_end_of_a_picked_part_is_heard_with_what_follows_it`; ffmpeg `the_sound_is_44_khz_stereo_and_any_sound_goes_to_16_khz_mono` |
| AC11 | detect `tags_in_polish_and_ones_stuck_to_a_word_are_sounds` |
| AC12 | The bug hunt's videos, before and after: below |

Older tests that changed, because what they expected was one of these bugs:

- `a_sentence_said_without_a_pause_goes_to_who_it_sounds_like`: "Hm?" goes to who it sounds like (V3).
- `a_pause_or_a_long_stretch_starts_a_new_line`: the 1 s is after a finished sentence (V13).
- `found_lines_get_a_second_more_on_each_side`, `a_new_project_finds_its_characters_and_lines_saves_them_and_is_ready`: 0.3 s into the other's speech (V9).
- whisper `a_letter_in_two_tokens_stays_whole`: 谢谢 is two letters with a time each (V5).

## The videos, before and after

The bug hunt's nine videos where it's known who speaks when, with default settings and the same recognized words and voices on
both sides. "Room" is lines with more than 0.3 s of somebody else's speech in their room. "Cut" is starts and ends of lines where
the person already or still speaks (by more than 0.03 s), and the longest of them.

| Video | People really | People found | Time with the right person, % | Lines where nobody speaks | Room | Cut | Longest cut, ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| es_talk | 6 | 7 → 6 | 91.7 → 95.7 | 0 → 0 | 13 → 0 | 0 → 3 | 0 → 240 |
| pl_talk | 4 | 5 → 4 | 97.7 → 98.7 | 0 → 0 | 16 → 2 | 0 → 0 | 0 → 0 |
| pl_talk_music | 4 | 5 → 4 | 98.3 → 98.3 | 2 → 0 | 13 → 3 | 1 → 0 | 360 → 0 |
| vox8 | 2 | 2 → 2 | 94.7 → 94.7 | 0 → 0 | 26 → 0 | 12 → 7 | 1620 → 980 |
| vox20 | 5 | 6 → 6 | 81.4 → 81.4 | 0 → 0 | 11 → 0 | 3 → 3 | 2339 → 306 |
| vox22 | 3 | 4 → 4 | 89.4 → 89.3 | 0 → 0 | 17 → 1 | 4 → 2 | 690 → 170 |
| vox23 | 10 | 10 → 10 | 97.5 → 97.5 | 0 → 0 | 21 → 13 | 1 → 2 | 1250 → 1250 |
| vox30 | 4 | 3 → 3 | 94.2 → 94.2 | 0 → 0 | 1 → 0 | 0 → 0 | 0 → 0 |
| vox38 | 1 | 1 → 1 | 99.4 → 99.3 | 1 → 0 | 0 → 0 | 6 → 2 | 330 → 330 |

- With the number of characters given: vox30 with 4 is 71.1 → 100 %. One more than there are is a little worse: pl_talk with 5
  is 97.7 → 94.3 %.
- The price of less room (V9): where people talk over each other, a line can end while its person still says the last word. That's
  the three cuts in es_talk.
- Film clips: the script was read next to the lines, as it isn't known who speaks when. No dashes left (38 lines in two films had them).
  *She-Devil*, with speech recognition run again: none of the 14 copies is left, and the dialogue under them is there.
- "Yes." in *Anatomy of a Murder*: one that went to the lawyer is now the witness's, one that was the witness's is now the lawyer's, one is
  still wrong. A word that short often sounds like both.
- Speech recognition again on Japanese (1 line → 2) and Chinese (1 → 3, one for each sentence). In the Japanese one it misses the
  second of three sentences, as it did before.
- Parts that end inside a word, heard with nothing, 1 s and 2 s after them, five parts of three videos: with nothing, one part missed
  its whole last sentence and one ended in a made-up word. Both are right with 1 s and with 2 s, and the other three have the same words
  but for a last one that isn't whole. Each length had one part it did worse on: 1 s missed two words, and 2 s left out the full stops and commas,
  which put one word with the next person.
- *Anatomy of a Murder* on a Mac gave a fourth character, with three "Yes." and "Manion?". Short words sound more like each other
  than like who says them, and words timed a little longer than here, as another computer does, are enough for that. With eight sets of word times, the same to 0.77 s longer, 4 of 8 gave four
  characters. Now all 8 give three, and the lines of the 23 videos tried are the same as before this change.
  Test: detect `the_same_word_over_and_over_is_not_a_person`.
