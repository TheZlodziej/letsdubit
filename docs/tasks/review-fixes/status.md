# DUB-18 status

| # | Finding | Status | Reproduction / test |
| --- | --- | --- | --- |
| 1 | Try again kills recoverable projects | Fixed | Reproduced: `trying_again_uses_the_copy_already_in_the_project` (tests/contract/core_project.rs) failed with Unreadable |
| 2 | Clip dialog shows old parts | Fixed | Reproduced: "#2 Clip shows the parts after a cut" (tests/ui/review-fixes.test.tsx) showed 1 part instead of 2 |
| 3 | Failed cut reported as success | Fixed | Reproduced: two "#3" tests in tests/ui/review-fixes.test.tsx (editor said "Saved…", row showed nothing) |
| 4 | Later cut shortens lines across old joins (and widening stretched lines) | Fixed | Reproduced: `a_later_cut_keeps_lines_that_cross_an_earlier_join` gave 5020–6000, `widening_the_parts_does_not_stretch_a_line_over_restored_video` gave 8000–42000 (client/core/src/clip.rs) |
| 5 | Removed offline player rejoins | Fixed | Reproduced in the running app by the reviewer (3 POVs, own relay); regression `a_player_removed_while_away_is_told_when_they_come_back` (server/relay/src/rooms/hub.rs). Relay image needs a rebuild |
| 6 | Own lobby hidden after a joined party ends | Fixed | Reproduced: "#6 after a party you joined ends, hosting shows your own lobby" (tests/ui/review-fixes.test.tsx) showed "The party ended." |
| 7 | Speech model download loses state + can run twice | Fixed | Reproduced: "#7 leaving Settings and coming back…" (tests/ui/review-fixes.test.tsx) found no progress bar; the desktop also refuses a second download now |
| 8 | Browser player on a phone | Fixed | Reproduced in headless Edge at 375×812: side panel ran to x=561 of 375, code field 44 px ([before](phone-before.png), [after](phone-after.png)); regressions "#8" in tests/ui/review-fixes.test.tsx |
| 9 | Rows/editor stuck busy when the answer comes after the final event | Fixed | Reproduced: two "#9" tests in tests/ui/review-fixes.test.tsx (row stayed on "Making playback copy", editor never showed the error) |
| 10 | Downloads and line finding cannot be stopped; busy projects cannot be deleted | Fixed | Confirmed in code (progress callbacks always returned true, Delete disabled while busy); regression "#10" in tests/ui/review-fixes.test.tsx. Stop also ends the FFmpeg yt-dlp started (taskkill /T) |
| 11 | Half-written download reused after a crash | Fixed | Confirmed in code (`--no-part` wrote straight to download.mp4; `needs_download` is false once it exists); regression `a_download_is_written_aside_until_it_is_complete` (client/adapters/yt-dlp) |
| 12 | Long YouTube title / file name refused as the default name | Fixed | Confirmed in code (title passed as-is, `name_from_file` unchecked); regressions "#12" (tests/ui/review-fixes.test.tsx) and `a_project_is_named_after_the_file` (tests/contract/core_project.rs) |
| 13 | "Plays for" adds overlapping parts | Fixed | Reproduced: "#13" (tests/ui/review-fixes.test.tsx) showed 0:40 for 0:30; the dialog now also says which parts overlap |
| 14 | Small window breaks New project and the Projects list | Fixed | Seen by the reviewer at 760×520; dialogs now scroll within the window and the Name column keeps 160 px; regressions "#14" in tests/ui/review-fixes.test.tsx |
| 15 | Leaving In/Out unchanged rounds the time | Fixed | Reproduced: "#15" (tests/ui/review-fixes.test.tsx) showed "Not saved" after focus and blur |
| 16 | Tick all with a search ticks hidden lines | Fixed | Reproduced: "#16" (tests/ui/review-fixes.test.tsx) found "Remove 4 lines" with 2 shown |
| 17 | Arrow keys on a splitter also move the selected line | Fixed | Reproduced: "#17" (tests/ui/review-fixes.test.tsx) |
| 18 | Picked line not scrolled into view; timeline does not follow the playhead | Fixed | Confirmed by the reviewer in the app (line 26 off-list, playhead at x=1459 with scrollLeft 0); regression "#18" (tests/ui/review-fixes.test.tsx) |
| 19 | Editor layout breaks in a small window | Fixed | Reproduced at 960×600 (the minimum window): lines list 0 px; now 2 rows, video 400 px ([after](editor-960x600.png)); regression "#19" (tests/ui/review-fixes.test.tsx) |
| 20 | Duplicate character names only refused at Save; error stays after undo | Fixed | Reproduced: "#20" (tests/ui/review-fixes.test.tsx). Also: renaming to the same name no longer adds an undo step |
| 21 | Save dialog and red/amber marks miss bits under 1 s that a cut drops | Fixed | Reproduced: `partsWithout` drops a 0.5 s bit that `afterCuts` kept; regression "#21" (tests/ui/review-fixes.test.tsx); the marks now use `effectiveCuts` |
| 22 | Keyboard edits still work while the new video is made | Fixed | Reproduced: "#22" (tests/ui/review-fixes.test.tsx), ↓ moved the selection under the cover |
| 23 | Host a party while joined creates a hidden lobby | Fixed | Reproduced by the reviewer in the app; "Host a party" is now off while you're in someone's party; regression "#23" |
| 24 | Host can join a party and lose their lobby | Fixed | Reproduced by the reviewer; "Join a party" is off while hosting; regression "#24 #25" |
| 25 | Joining another party while in one does nothing | Fixed | Same rule: Join a party is off while you're in a party you can leave first (see 26) |
| 26 | Players can't leave | Fixed (part) | "Leave party" in the player's lobby (desktop and browser); regressions "#26". Not changed: a closed browser tab still keeps its place until the host removes it, because a reload must keep the place |
| 27 | A player can take the host name | Fixed | Confirmed in code (relay only compared players); the host now sends its name with CreateLobby and the relay refuses it; regression `players_cannot_take_the_host_name` (server/relay). Wire change: relay and desktop must be rebuilt together |
