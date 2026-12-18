# Tests: New project from a YouTube link

| AC | Test |
| --- | --- |
| AC1 | core youtube.rs "youtube_links_of_every_usual_shape_become_one_watch_link"; yt-dlp "reads_the_title_length_and_picture_and_says_what_went_wrong"; youtube-import.test.tsx "a pasted link is looked up…" |
| AC2 | core youtube.rs "anything_else_is_refused"; youtube-import.test.tsx "a link that isn't a YouTube video, or can't be opened, says why" |
| AC3 | core youtube.rs "a_part_is_kept_inside_the_video_and_at_least_a_second_long"; yt-dlp "asks_for_just_the_part_as_mp4_and_ends_options_before_the_link"; youtube-import.test.tsx "with start and end marks…", "From and To: empty is the start and the end…" |
| AC4 | contract core_project "a_link_downloads_its_part_then_imports_like_a_file"; yt-dlp "reads_progress_from_yt_dlp_and_from_ffmpeg"; project-folder "a_linked_project_keeps_its_link_and_part"; youtube-import.test.tsx "the row says it's downloading…" |
| AC5 | contract core_project "a_failed_or_stopped_download_leaves_the_project_unfinished_to_try_again" |
| AC6 | youtube-import.test.tsx round 2: not a drop zone, Paste, Ctrl+V anywhere |
| AC7 | youtube-import.test.tsx "The tool was supposed to be installed automatically"; yt-dlp "deno_and_ffmpeg_are_passed_to_yt_dlp" |
| AC8 | tests/architecture (unchanged rules) |

Real download (15 Dec, my copy of the app): "Me at the zoo", From 0:02 To 0:10, became an 0:08 project with 2 lines (real-lookup.png, real-imported.png).

Regressions (Jakub, 15 Dec): youtube-import.test.tsx "YouTube import feedback", "YouTube panel, round 2", "YouTube tools".
