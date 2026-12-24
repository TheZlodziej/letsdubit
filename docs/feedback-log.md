# Jakub's requests: done and not done

Every request, newest first. Status is one of: **Done** (with the commit), **In progress**, **Not started**, **Can't reproduce**.

## 23 Dec 22:15: lines less than 1 second apart join (DUB-101)

- "In our algorithm we join lines that are less than 5s (or 3s) apart. Make it 1 second apart now": it was 3 s, now 1 s. **Done.** Test: detect.rs `a_pause_or_a_long_stretch_starts_a_new_line`.

## 23 Dec: no line editing in a game (DUB-94)

- "Remove edition of lines in singleplayer game (and code related to that)": Record's Line start and Line end handles are gone (17 Dec 03:20), for the host in a party too, as it's the same screen. Lines are changed in the line editor only. **Done.** Tests: record-editor-feedback.test.tsx "Record never changes a line".

## 21 Dec 16:11: who says which line, checked in the app (DUB-61)

- Blowfish with 2 people, "Yeah, man" in the first line "is said by Jessie" ("but it works better than before"): a turn put with the wrong person moves before the sentences are given out. That also puts One Tree Hill's "It's more like a date to me" with the friend. **Done.** Test: core detect.rs `a_turn_put_with_the_wrong_person_moves_before_the_sentences_are_given_out`.

## 21 Dec 02:47: speaker recognition with the number of people given (DUB-61)

- "I gave it ... even number of people in it and it recognized it bad": the voices are joined by their voice prints into the number given, instead of by sherpa-onnx. Tests: core detect.rs `the_one_tree_hill_short_joins_into_its_three_people`, core_speech.rs `the_number_of_characters_the_host_gives_groups_the_voices_by_their_prints`.
- 03:04 "it doesnt assign them to correct person when they are having a conversation without pauses": each sentence goes to the person it sounds most like. Tests: core detect.rs `a_sentence_said_without_a_pause_goes_to_who_it_sounds_like`, `a_word_two_people_talk_over_goes_to_the_shorter_turn`.

## 20 Dec 21:05: Delete last in the Projects and Library menus (DUB-51)

- "Delete should always be last after splitter": both row menus go Edit (Projects only), Rename, the rest, Reveal in File Explorer, a divider, then Delete. **Done.** Tests: projects.test.tsx "context menu for every project", dubbing-feedback.test.tsx "lists what you exported".

## 20 Dec 05:10: a local party and its server are one (DUB-50)

- "host a party local button should automatically start local server": Host party on Local starts it, then opens the lobby. The port is on the Host card now, as the tab isn't there before.
- "The Local server pane should be hidden until the server is started": it's in the sidebar only while the server runs.
- "Stop server should also close the lobby", "Closing a lobby should also close the server": either closes both, and a local lobby that ends by itself stops its server. Test: local-party-server.test.tsx.

## 20 Dec 04:41: Muted exports and Leave party (DUB-37, DUB-36)

- "When i export with slider on the right (Muted) it is sometimes not muted. I can still hear the original, very quited but can hear it": where an undubbed line overlapped a take, Muted only turned the original down 15 dB (asked for on 18 Dec 03:56). Muted is now silent under every take; every other setting still keeps undubbed people audible there. Tests: core export.rs, the ffmpeg adapter's mix test.
- "Leave party should also be just x button": a × on the code's row, like Close lobby. Test: party-modes.test.tsx.

## 20 Dec 04:31: the next game waits for everyone (DUB-49)

- "host could start another game before everyone pressed back to lobby": Start recording is off until every connected player is back in the lobby, and the status bar names who it waits for. Tests: back-in-lobby.test.tsx, core_host.rs, core_player.rs.

## 20 Dec 04:30: the host's last line (DUB-31)

- "after I finish the last line, the Next line button should switch to Finish [Enter], which should either take you to the progress screen. This happens on web but not on desktop": the host's Record screen counted the players' lines too, so there was always a next one. It counts only the host's. Test: takes.test.tsx "after the host's last line the button is Finish".
- Found with it: moving a line's start or end there saved the project with the host's lines only, which removed the players' lines. Test: takes.test.tsx "moving a line's start keeps the players' lines".

## 20 Dec 04:28: scrollbars on the Record screen's tracks (DUB-26)

- "this scrollbars should not appear": the playhead at the right end stuck out by 1 px, so a scrollbar came up below, and it took the room that then brought up the one on the side. The tracks never scroll now, and the video splitter stops where they still fit. Test: record-feedback.test.tsx.

## 20 Dec 03:37: the in-app update installs nothing (DUB-37)

- "now the update downloaded and crashed": the app closes for its installer, and Windows then ended the installer too, as the app ends everything it started when it closes (so FFmpeg never stays running). The installer may outlive it now; FFmpeg still ends. Versions up to 0.1.38 can't update themselves and need the setup file from the release page once. Tests: ffmpeg lib.rs `an_updates_installer_outlives_the_app_and_the_rest_does_not`, desktop-updates.test.ts.

## 20 Dec 02:55: the installed app crashes on finding lines (DUB-34)

- "crash when i reinstalled the app and then it tried to post process downloaded youtube video. It might be related to changing directory of stored files": not the folder. The release's whisper.cpp was built for GitHub's processor (AVX-512) and his doesn't have it; releases are built for every processor with AVX2 now, and the build checks it. Test: desktop-release.test.ts "Runs on other processors than the one it was built on".

## 19 Dec 23:05: large YouTube videos (DUB-16, DUB-7, DUB-48)

- "When youtube video is large it just fails with weird error. Can you make it never fail no matter the size?": a part over 2 minutes is cut on the PC from the whole download; cut from the network it came out without a picture. Every download is checked for its picture, goes on after a dropped connection, and leaves nothing behind when it fails. Tests: yt-dlp lib.rs.
- Found on the way: telling the voices apart took over 25 minutes for 17:40 of video (one thread for each processor). It uses 2 threads now, about 5 times faster with the same answer. Test: sherpa lib.rs `more_processors_do_not_mean_more_threads`.
- Found on the way: an installed app couldn't make a playback copy, a clip or an export of any video, as the FFmpeg it ships lacks two options the app asked for (DUB-48). Test: ffmpeg lib.rs `the_shipped_ffmpeg_makes_the_playback_copy_the_clip_and_the_export`.

## 19 Dec 22:22: the projects folder on a first start (DUB-21), red errors (DUB-47)

- "when setting the up for the first time (wizard) you cannot change project's folder... Can't save the folder: The system cannot find the path specified. (os error 3)": the app's own folder is made with the profile, at the wizard's end; saving the projects folder makes it now. Test: main.rs `the_projects_folder_is_kept_before_the_first_profile`.
- "this error should be in red (as well as all the other errors - if they aren't make a separate task that will fix all of the errors)": DUB-47. The wizard's was red already; a failed update and model download errors weren't as they should be. Test: `tests/ui/red-errors.test.tsx`.

## 19 Dec 22:18: the timeline goes to the picked line's track (DUB-31)

- "when you select a line in table in lines editor it should not only focus it horizontally but also vertically so you can see that line in the timeline": picking a line also scrolls the tracks up or down until its character's track is in view. Test: review-fixes.test.tsx "picking a line scrolls the timeline up or down to its track".

## 19 Dec 22:17: one person's lines that overlap (DUB-30)

- "you once had a task to connect lines that arent at least 3 seconds apart... One of them ends at 22.9 and the other starts at 22.2": they stayed apart because somebody else spoke in between, and because together they ran over 12 s. Now a person's lines less than 3 s apart join whoever speaks in between, up to 20 s (was 12 s). Where a longer one is cut, the room around the two parts no longer overlaps. Tests: detect.rs `one_persons_lines_join_across_somebody_elses`, `a_sound_between_one_persons_words_joins_them_all`, `one_persons_padded_lines_never_overlap`.

## 19 Dec 22:14: Regenerate is an icon

- "Regenerate button for computer ID can be changed to refresh buton (or the same one as revert basically)": a square icon button the size of Use default, with the same arrow turning forward (the one turning back stays for Use default). Test: `tests/ui/regressions.test.ts`.

## 19 Dec 22:13: model downloads and the projects folder

- "when downloading a model, I'd like to see some progress (both in wizard as well as in settings). Right now it is buggy and shows progress only in settings and on wrong model too and in wizard it doesnt show anything at all": the bar was drawn on the model the screen still had as chosen. The running download now says which model it is, on every screen, and its bar goes under that model's text.
- "When changing the storage to a different one, I'd like to be able to move all current files to new location too if there were any": Change asks "Move your projects too?" when there are projects; Move projects shows how far it is. On another drive they are copied, and the originals go only once the app uses the new folder. It refuses to write over a project, or to move while a project is being made or the lobby is open.
- Tests: `tests/ui/model-progress-and-move.test.tsx`, `client/adapters/project-folder/src/moving.rs`.

## 19 Dec 22:11, People (DUB-36)

- "On the browser, we can move the connected icons to the right since the player cannot see the kick player button": at the right edge for every player, in the app too, and in Singleplayer. The host keeps the space for the cross. **Done.**

Tests: party-modes.test.tsx "People: the connected dots".

## 19 Dec 22:08, errors (DUB-36)

- "when changing name in lobby, if the name collides it should be displayed as error on status bar": for the host and the players. **Done.**
- "all the errors are red and do not need the "Error:" keyword": in every status bar; a test fails on "Error:" in the UI. **Done.**
- "All the errors should also be separated by pipe (|)": every error shows, not only the last one. The web's Join, Local server, Settings and the setup wizard moved theirs to the status bar too. Dialogs have no status bar and keep theirs. **Done.**

Tests: status-bar-errors.test.tsx, party-modes.test.tsx, player-flow.test.tsx.

## 19 Dec 21:51, the lobby's Party panel (DUB-36)

- "the close button should be centered with lobby code/address": the label is above the row, which holds only the code or address and the cross. **Done.**

Tests: party-modes.test.tsx "Close lobby is a cross with no label".

## 19 Dec 21:47, the lobby's Party panel (DUB-36)

- "close lobby could be an cross (x) button only. No need for the label": a cross, online too; its name shows on hover. **Done.**
- "the server address (locally hosted) should be the webapp's address. It could also be a little bit bigger": https://192.168.1.134:6767 at 17 px (was ws://… at 14 px). Join in the app takes it too. **Done.**

Tests: party-modes.test.tsx, local-multiplayer.test.tsx.

## 19 Dec 21:24, title bar (DUB-36)

- "when hosting the game locally hide the title or call it {Name}'s lobby": the title bar says "Jakub’s lobby" in a local party, for the host and the players, and follows the name typed in the lobby. Online keeps "Lobby KXR-428". **Done.**

Tests: hosting-modes.test.tsx "a local lobby is titled by its host's name, ...".

## 19 Dec 21:15, lobby (DUB-36)

- "clips sent column should be either a checkmark or status (%) or cross (x) if it fails and option to retry": a percentage while clips go, a green check mark when all are there, a red cross with Try again when one can't be made. Trying again really makes it again; before, the app remembered the failed one as made. **Done.**

Tests: clips.test.tsx, core_host.rs "a_failed_clip_...", main.rs "a_failed_clip_is_made_again_when_wanted_again".

## 19 Dec 21:14, lobby (DUB-36)

- "remove the Choose a player option now since keep original is the default": gone from Played by. When a player leaves or is removed, their characters go back to Keep original voice, and Start recording no longer waits for "every character a part". **Done.**

Tests: cast.test.tsx, takes.test.tsx, core_host.rs.

## 19 Dec 21:08, Play screen (DUB-36)

- "when you click online/local i dont want the height of the elements to change": Join a party has one field fewer in Local, so every card got shorter. An empty row keeps its place. The web version's Join a party already kept its height. **Done.**

Test: party-modes.test.tsx "the card is as tall in Local as in Online".

## 19 Dec 20:12, lobby and the web version (DUB-36)

- "when selecting a project in game it should by default select Keep original voice for every character": done in the host session, so players see it too (their lobby says Original voice). **Done.**
- "if any player is unassigned it should show a warning when pressing start": Start recording asks, naming the players with no character (and you, when nobody has one); the footer names them before that. **Done.**
- "when hosting a game and pressing start server, i do not want the lobby to automatically open": starting the server only starts it. **Done.**
- "web version without sidebar": gone on every page; the title bar's Forward works there now, as Back did. **Done.**
- "web version of the app should allow to switch from Online to Local": the switch, with the address filled in and the port beside it. **Done.**

Tests: cast.test.tsx, web-join.test.tsx, lobby-server-feedback.test.tsx "starting the server opens no lobby", core_host.rs.

## 19 Dec 19:58, Play screen (DUB-36)

- "The default should be disabled if it is using the default": Browser link base's button stayed on; it now knows the build's link base. **Done.**
- "Join a party online server is missing the default and paste": Server has both. **Done.**
- "The default values should come from building system": build.rs takes them from the branch, dev.letsdubit.pl or, on main, play.letsdubit.pl; the release workflow sets the same. The build's link base is no longer saved in the profile, so a later build's default takes over. **Done.**
- "'Local server is on at ws://...' should not appear at all in Play": removed. **Done.**
- "Local server button in lobby screen should be removed": removed; the sidebar has it. **Done.**
- "Errors should appear in status bar in Play screen": all of the Host and Join cards' errors; the field keeps its red edge. **Done.**

Tests: party-modes.test.tsx "Play's defaults and errors" and the Host, Join and lobby tests beside it; branch_server.rs.

## 19 Dec 19:48, Play screen (DUB-36)

- "only centered horizontally and normal alignment to top (flex start)": replaces the 19 Dec ask to centre the cards in the window. **Done.**
- "They should span the same size no matter which row": every card is as tall as the tallest, also when Singleplayer wraps to its own row. **Done.**

- 19:55 "The host a party server is missing 'use default' revert button": it was hidden when the build has no default server, as in `pnpm dev:desktop`. It now always shows on Host and Join, off only without a default, and debug builds have a default (see 19:58). **Done.**

Tests: party-modes.test.tsx "the cards start at the top, all one size". hosting-modes and join-server "without a default".

## 18 Dec 12:52, play test (DUB-38)

- "The players do not see progress screen (they should be, and should also start in it)": players land on Progress, the host's table without End recording; Record your lines opens Record once their clips are in. **Done.**
- "You cannot go back to progress screen from dubbing": Back and Finish go to Progress, for host and players; a player's takes stay for the whole game. **Done.**
- "changed player's assignment but the old lines stayed": a player kept every clip they were ever sent. They now drop the clips of a character they lose, and get them again if it comes back. Picking another project in the same lobby had the same cause (found lines are l1, l2… in each): it now starts with nobody cast and nothing sent. **Done.**
- "History for game (back arrow) should be erased after game ends": **Done** for parties. Dubbing alone keeps Back from Export to Record, the only way to redo a line.
- "is multiple file downloading possible?": answered in the thread; nothing built.
- "the record again refresh icon ... counter clock-wise ... a button with an icon (like a square one)": **Done.**

Tests: player-progress.test.tsx, core_player "clips_of_a_character_given_to_someone_else_are_dropped", core_host "a_character_taken_away_and_given_back_is_sent_again" and "another_project_starts_with_nobody_cast_and_nothing_sent".

## 18 Dec 03:56, play test (DUB-37)

- "local has ?server and online has /j/{code}. Maybe we should use a single notation": the local link is now `/j/local`; old `?server=` links still work. **Done.**
- "copy link doesnt take into account browser link base": hosting waited for nothing, so it read the old base; it now starts after the save. **Done.**
- "completely lock that input when lobby is running": Relay server and Browser link base are locked while a lobby is open. **Done.**
- "record again when testing mic should just be a refresh icon button": **Done.**
- "end recording before everyone finishes should produce popup": End recording? says how many lines have no take. **Done.**
- "'finish early' button should now be a back to the lobby button": no Finish early in a party; Back goes to the lobby and keeps recorded takes. **Done.**
- "Next line button when dubbing should automatically switch to Finish [enter]": once nothing else needs a take. **Done.**
- "missing 0 takes stat ... do not show 0 takes for original voice": **Done.**
- "the height changes because files structure is chaning": the Files list keeps room for all files. **Done.**
- "slider should be up to -40 db then all the way right should be muted. No need for the checkbox ... When it's at 0, do not add -": **Done.**
- "when voices overlap and we do mute the other characters get muted (if not dubbed)": where an undubbed line is spoken under a take, the original is turned down 15 dB at most. **Done.**

- 04:22 "cannot join the lobby through the link from host (I think the local code is breaking it)": the local server served a web app built before /j/local, which read "local" as a code. Starting or building the desktop app now builds that web app first. "if code is local maybe you should not show that input": a browser opened on a party server has no Party server field. **Done.**

All tests: playtest-18dec.test.tsx; core export.rs and the ffmpeg adapter for the overlaps.

## 18 Dec, online play and the rest of the play test (DUB-34, 35, 36)

- "Okay let's work on the server version now with relay": an Online party was played end to end against a relay on this PC (join by `/j/CODE`, clips, waveform, takes, export download, rejoin). Found and fixed: table headers ran together ("LinesPlayed by"), the code buttons cut off "New code", the player's lobby rows ran together ("3You"), and a player who rejoined got 2 of 3 clips (the clip maker remembered them; each rejoin is now a new round). Tests: table-alignment.test.tsx, core_host "someone_who_comes_back_is_wanted_in_a_new_round". "skip deployment to real server for now".
- "there should be just one and that you should be able to see how other players are doing": one Record your lines button in the host's Progress footer and in the player's lobby while recording; the per-character buttons are gone. Test: one-record-button.test.tsx.
- "fun stats like who did how many takes for each character": every recording counts; a kept take tells the host how many takes its line took; Export and Result show takes per character and "Most takes". Tests: take-stats.test.tsx, core_host, core_player, codec-json.

## 17 Dec 23:54, play test (DUB-33)

- "in any table that exists in the app...": numbers right, text left, times, statuses and icons centred, by shared `.c-num` / `.c-mid` classes on every table (Projects, Dubbed videos, editor, lobby cast and people, Progress, Local server). Test: table-alignment.test.tsx.
- "timestamp should contain time too": the export's folder and zip name have the time on the user's clock, "2026-12-18 00-11". Test: core export.rs folder-name test.
- ""N of M kept" is useless info": Record says "N left". Tests: finish-early.test.tsx, record-line.test.tsx.
- "Once you record all lines instead of Next line there should be [finish your takes] button...": once every line has a take, Finish your takes (Enter) keeps them all and goes to Progress (host) or the lobby with everyone's progress (player). Before, a take left un-kept on another line sent you back there. Test: finish-early.test.tsx.
- "need an option to change mic while dubbing": Record has a Microphone picker next to the level; the pick is remembered. "preview microphone in lobby": the player's lobby has Test mic. Test: mic-while-dubbing.test.tsx.
- "no original waveform preview in the web when someone joins a party": players' Original comes from each line's clip, decoded in the browser. Test: mic-while-dubbing.test.tsx.
- "when re-exporting do not allow players to download (and cancel the downloads...)": exporting again takes the result back from every player (ResultWithdrawn) and drops pieces still on their way; the new export is shared when it's done. Tests: core_host, core_player, codec-json.
- "when re-exported the video the preview stopped working": the preview gets a new address each export. Test: export.test.tsx.
- "it kicked one of the players, she couldn't rejoin and couldn't download fully exported version": the host sent the whole export to the relay at once; the relay drops a player whose queue passes 64 frames, and every rejoin sent it all again. Pieces now go 32 at a time, one more as each arrives (Got). Tests: core_host "a_big_result_goes_a_window_at_a_time", core_player "every_piece_that_arrives_is_answered".

## 17 Dec 23:20, one name for one action (DUB-32)

- "the Delete line should be Remove line to stay consistent. Add consitency check to the workflow so this doesnt happen next time": the lines list menu says Remove line / Remove selected. tests/ui/consistent-names.test.ts reads every menu label and fails when one thing has two synonymous verbs (Delete / Remove). CLAUDE.md and the workflow doc's UI review checklist gained the check.

## 17 Dec 19:03, sentence ends to the next person (DUB-30)

- "The begining of the sentence starts correct but then end goes to another person that has a line right after": whoever starts a sentence now keeps it to its end (when the rest is at most 4 s); a change one word into a sentence moves back to its start. Replaces the two-word limit from 18:34. Test: detect.rs `whoever_starts_a_sentence_keeps_it_to_its_end`.

## 17 Dec 18:34, line endings to the wrong character (DUB-30)

- "when a line ends and another one starts, sometimes the ending goes to wrong character": word times and voice turns don't line up exactly, so a change of voice landing one or two words (at most 1.5 s) off a sentence end now moves to that sentence end. Test: detect.rs `a_voice_change_a_word_or_two_off_a_sentence_end_moves_to_it`.

## 17 Dec 18:33, lines close together (DUB-30)

- "if a character has lines that are like less then 3s apart you should just join them together": the pause that starts a new line went from 0.8 s to 3 s (a line still stops at 12 s, and when another voice speaks). Test: detect.rs `a_pause_or_a_long_stretch_starts_a_new_line`.

## 17 Dec 18:21, laughs and sighs (DUB-30)

- "weren't you supposed to use the whisper for this?": laughs and sighs now come from Whisper's own sound tags (`(laughs)`, `[sighs]`), with non-speech tags allowed and a prompt that has tags in it. The CED sound model, its download and its progress step are gone. Tests: detect.rs tag tests, whisper `whisper_may_write_sound_tags_and_is_nudged_to`, core_speech.rs.
- "It detected a sigh and here we go but it put it as separate stuff even though their starting time differes in 0.6s... It even assigned them to the same person": a sound next to the same voice's words, with less than the 0.8 s line pause between, joins their line (`*sighs* Here we go.`). Test: detect.rs `a_sigh_just_before_the_same_voice_speaks_is_one_line_with_the_words`.
## 17 Dec 23:02, Delete in the lines list menu (DUB-31)

- "lines list missing right click > delete (context menu)": right-clicking a line in the editor's list now offers Delete line (or Delete selected with two or more ticked, which asks first like the Delete key). Tests: line-editor.test.tsx "Deleting from a line's right-click menu".

## 17 Dec 22:50, Export footer (DUB-31)

- "No back to lobby button for the host. If a user presses it before exporting warn him.": Export has Back to lobby. Before anything is exported it asks "Back to the lobby? This game isn't exported yet." Test: export.test.tsx "End recording opens Export for the party's project".
- "Show in folder btuton shouldnt exist. Instead do clickable directory that will do the same": the path after "Saved to" is a button that opens the folder, on Export and on the player's Result (components/Notices.tsx). Tests: export.test.tsx, result.test.tsx, short-path.test.tsx.
- "Split different notifications with pipes (|)": the status bar shows each notice once, separated by a muted "|". Test: export.test.tsx "notices in the status bar are split by pipes" (checks the .footer-sep rule).

## 17 Dec 22:24, every game starts clean (DUB-31)

- "remove all the memory about lines previously made - it should be a fresh start every time you make new lobby. The only time you should be able to restore is when someone disconnected but the lobby is still there and you rejoin to the same game (round).": Start recording (and Dub alone) now clears the project's takes without asking, and the host's lobby forgets the last game's kept lines. The Start over / Continue question is gone. Rejoining a running round doesn't go through Start, so it keeps everything. Exporting again still works until the next game starts. Tests: dubbing-feedback.test.tsx "a project with takes from before starts clean, without asking" (changed from DUB-29's Start over tests), export.test.tsx "each game in a party starts clean", core_host "a_new_game_starts_with_nothing_kept".

## 17 Dec 22:14, exporting again asks and replaces (DUB-31)

- "Ask if user wants to export again if he already did and that it's gonna override the previous export": a second Export to the same destination asks "Export again? This replaces the previous export." and then exports into the last export's folder, removing its old files and its Dubbed videos entry. Only a folder the Dubbed videos list knows is replaced; a different destination makes a new export without asking. Tests: export.test.tsx "exporting again asks first, then replaces the last export", export.rs "exporting_again_replaces_the_last_export_and_nothing_else".

## 17 Dec 22:14, players get the whole export zipped; Export shows the video on the left (DUB-31)

- "The player should be able to download the same stuff as host just zipped.": after exporting, the host zips the export folder and sends it; players download one zip named after the folder (desktop and browser), and the dubbed video inside it still plays on Result. The zip is made with the standard library (stored entries, `client/core/src/zip.rs`), no new dependency. Tests: zip.rs unit tests, core_player "the_result_is_counted_as_it_comes_and_saved_once_whole", clips.rs "the_result_is_kept_with_its_subtitles_and_the_zip", wasm "a_browser_keeps_the_dubbed_video", result.test.tsx zip downloads.
- "The host should see the final thing on the left and right side export settings and files structure.": Export now has the dubbed video on the left and Include, Mix, Destination and Files on the right. Test: export.test.tsx "the video is on the left; the settings and the files are on the right".

## 17 Dec 21:26, no connection status off the relay (DUB-31)

- "lobby in local/singleplayer should not show connected status. only in online gameplay through relay.": the host's lobby shows it only when hosting Online, and a player's lobby only in a relay lobby (one with a code). Test: hosting-modes.test.tsx "a local lobby shows no connection status".

## 17 Dec 21:26 and 21:27, the next game, downloads, the host's preview and closing the lobby (DUB-31)

- "When the host started new game the player's screen should also go to new game": End recording now ends recording for everyone (it used to only open Export), players go to Result and wait there, and the next Start recording takes them back to Record. The next game drops the last game's video for players and for anyone who joins later. Tests: result.test.tsx "Players' next game and downloads", export.test.tsx "End recording opens Export", core_player "the_next_game_drops_the_last_result", core_host "the_next_game_forgets_the_last_result".
- "Players do not see download button": each download is now a row with a Download button. Test: "each download has a Download button you can see".
- "Host (desktop) should also see video preview": after exporting with Dubbed video ticked, Export shows a Preview player. Test: export.test.tsx "after exporting, the host watches the dubbed video right there".
- "Cannot start another game in the same lobby": the lobby kept recording on because End didn't end it; fixed with the first item.
- "cannot close lobby once hosted ... this should also trigger a warning": a Close lobby button in the lobby footer, and the hosting mode can change again; with people in the lobby both ask "Close the lobby?" and name who will be disconnected. Tests: hosting-modes.test.tsx AC9 (changed) and "Close lobby closes it".

## 17 Dec 21:00 and 21:09, connection dots in one column (DUB-31)

- 21:00 "connection status can be also next to the icon (in corner) so they line up"; 21:09 "actually no, the dots on the other side are fine but just make them in one column": the dot on the icon was undone; in the Connected list the dot and the ⋮ now have columns of their own, so the host's dot lines up with the players'. The lobbies already had separate columns. Test: local-multiplayer.test.tsx "Connection dots line up in one column".

## 17 Dec 20:57, players get the result (DUB-31)

- "the players do not see the final result after everyone is done playing and cannot export anything": a browser player had no Result screen and its wasm player dropped the dubbed video; a desktop player had to find Result in the sidebar, and it turned off when the host ended recording. Now the browser keeps the dubbed video in memory (wasm `MemoryResult`) and downloads the video or subtitles; both apps open Result by themselves once the video starts coming, and it stays on after recording ends. The host still has to Export with Dubbed video ticked; that's what sends it. Checked: host exported, Edge's Result opened with the same bytes as the exported file (SHA-256 matched) and Download made "Dubbed video.mp4". Tests: result.test.tsx "Players get to the result by themselves", wasm `a_browser_keeps_the_dubbed_video`.

## 17 Dec 20:47, ?server=local (DUB-31)

- "actually can the query parameter be local and you'd just use the local address + ws://...": the lobby's link is now `https://<this computer>:<port>/?server=local`, and the web app reads `local` as the address it was loaded from, over wss:// (an https page can't open ws://). A full ws:// or wss:// address still works. Checked: Edge opened `https://127.0.0.1:6799/?server=local`, filled wss://127.0.0.1:6799 and joined. Test: local-multiplayer.test.tsx "the link's query names the server".

## 17 Dec 20:27, the local lobby shows only its link (DUB-31)

- "In local mode, when creating a lobby, do not show address of server and websocket. Make it just the wbsite pointed to this lobby url and copy button under it (when you click on the text it should also copy it)": the Local lobby panel shows only the website link to this lobby (`https://<this computer>:<port>/?server=wss://…`), which copies when clicked, with one Copy link button under it. Without a website (no web app, no Browser link base) it falls back to the server's address and Copy address. Test: local-multiplayer.test.tsx "a local lobby shows only its website link".

## 17 Dec 20:24, grey device icons (DUB-31)

- "Use grey icons for connected users (to show their devices. Show only their ip. Use similar style in lobby": the Connected list's device icon is grey (muted), with only the address under the name. The host's and player's lobby People rows use the same grey device icon by the name, then the dot; the Device column is gone. The lobby doesn't know players' addresses (online players come through the relay), so it shows none. Tests: local-multiplayer.test.tsx "the device icon is grey", "the lobby's People rows look the same".

## 17 Dec 20:23, one address field and Auto-scroll on the right (DUB-31)

- "auto scroll justified to the right": the Auto-scroll switch sits at the right end of the log's bar.
- "Remove ws:// from the server address (hide it). we will use the same input for both. Host the webapp by default. add Copy websocket address and copy website address next to each other": the field shows `192.168.1.134:` and the port; the Web app switch and the separate web address field are gone, and the server always hosts the web app. Under the field, Copy websocket address and Copy website address sit side by side. The panel starts 420 px wide so both buttons fit. Tests: local-multiplayer.test.tsx "one address field without ws://", "always hosts the web app".

## 17 Dec 20:05, the Server panel stays in the app's design (DUB-31)

- "this was supposed to be just inspiration of how to present the data. We need to stay consistant with the design": the cards, header pill and header Stop are gone; the panel is back to the app's layout (status, labelled fields, full-width Start or Stop, a Connected header over the table). Kept from the mock: the web app's address as a read-only field that follows the port, the count badge, the device icon rows, and Disconnect in each player's ⋮ menu. The old panel tests are back. Test: local-multiplayer.test.tsx "keeps the app's layout".
- Lesson: a mock Jakub sends shows what data to show, not a new look; match the canvas.

## 17 Dec 19:58, log search and auto-scroll (DUB-31)

- "server logs table should have auto scroll button and search bar on the bottom (first search bar, then auto scroll toggle)": a bar under the log holds a Search field (shows only matching lines) and then an Auto-scroll switch, on by default. Scrolling up turns it off; scrolling back to the end, or switching it on, follows new lines again. Tests: local-multiplayer.test.tsx "Server log: search and auto-scroll".

## 17 Dec 19:56, the sidebar's server dot (DUB-31)

- "the dot in collapsed list should be green. in expanded I think you should do the same (dot in corner of icon) because the running string doesnt fit there": the Running tag is gone; a green dot sits in the corner of the Local server icon while the server runs, open or collapsed. Test: local-multiplayer.test.tsx "Local server in the sidebar shows when it's on".

## 17 Dec 19:53, count badges (DUB-31)

- "The number in the corner with the background should be applied to every table or window that has count in the corner": one `.count` badge (raised background, rounded) now shows the counts for the editor's Characters and Lines, the host's and player's lobby People, and the Server panel's Connected. Progress "x / y" and the export's total size are not counts and stay plain. Test: local-multiplayer.test.tsx "Counts in a corner".

## 17 Dec 19:53, the Server panel (DUB-31)

- "the right side of the server should look similar to this. except make the uri a non-editable input (or editable but both ports will change at the same time": the panel has a header (Server, a Running / Stopped pill, Start or Stop), two cards side by side (Server address with the editable port; Web app with the Enabled / Disabled toggle and its address, read-only, following the port as you type) with icon-only Copy buttons, and a Connected card with a count, each row's device icon, a green dot and a ⋮ menu with Disconnect for players. The panel is 500 px wide by default so both addresses fit. Old panel tests (status icon, full-width Stop, Server address label, × Disconnect) changed to match. Tests: local-multiplayer.test.tsx "the Server panel".
- Not in it: the header's ⋮ menu from the mock (nothing to put in it yet).

## 17 Dec 19:51, Connected list (DUB-31)

- "this is how connected users should look like" (screenshot): each row of the Local server's Connected list has the device's icon (a monitor, or a browser window, in the primary colour) before the name over "Desktop 127.0.0.1", how long, and a green dot (yellow while connecting) at the end, beside Disconnect. Test: local-multiplayer.test.tsx "Connected list".

## 17 Dec 19:51, Local server status in the sidebar (DUB-31)

- "can you add this kind of tag in the tabs list on the left when the local server is on. If its collapsed, just yellow dot in the corner of an icon": the Local server item shows a green Running tag while the server runs; with the sidebar collapsed, a yellow dot sits on the icon's corner. Tests: local-multiplayer.test.tsx (tag, dot, stylesheet colours).

## 17 Dec 19:46, Web app toggle (DUB-31)

- "the web server was supposed to be a toggle switch": Web app is now an Enabled / Disabled toggle (the two-button style of Where to host), 30 px tall like the Server address field, Enabled by default. Tests: local-multiplayer.test.tsx (toggle, and the stylesheet height).

## 17 Dec 17:13, local multiplayer play test (DUB-31)

- "The address the host gave you." under Party server is gone.
- With the web app hosted, the lobby shows both addresses: the https web app and the ws:// server.
- "the web app label and toggle is too big": Web app is now a select (Enabled / Disabled) laid out like Server address, Enabled by default. The old switch test was changed for it.
- "nothing happens for the browser guy": the browser app had no Record screen and the web player kept no clips. Now a player (browser or desktop) goes to Record when the host starts; the web player keeps the host's clips in memory and sends kept takes back.
- "the host got all of them anyway": the host's Record from Progress lists only the characters set to the host.
- Tests: local-multiplayer.test.tsx, takes.test.tsx, client/wasm `a_browser_keeps_its_clips_and_lists_them`.

## 17 Dec 16:55, the local server hosts the web app (DUB-31)

- "do self-signed https": the Local server tab has a Web app switch. With it on, the server's port also serves the web app over https with a self-signed certificate (made once, kept in the app's data folder), and the web app joins over wss:// on the same port; plain http there is sent to https. Desktop apps still join over ws://. The lobby's Copy browser link then gives `https://<address>:<port>/?server=wss://<address>:<port>`. Players click through the browser's warning once. Tests: relay_web.rs, local_server.rs `the_certificate_is_made_once_and_kept`, local-multiplayer.test.tsx.

## 17 Dec 16:55, link parameters (DUB-31)

- "code=null|number (null=local lobby) ... server=string (server address that is default put int)": the website's Join a party fills Party server from `?server=` (it can still be changed) and Lobby code from `?code=`. No code, or `code=null`, means a local server's party: no code field. Test: local-multiplayer.test.tsx.

## 17 Dec 16:13, local multiplayer (DUB-31)

- "the local lobby should not need a code": the server the app runs holds one party; a second is refused ("This server already has a party."). Host a party, Local: Open the lobby, then the address players join shows where the code was (click to copy), with Copy address and Copy browser link; no New code. Join a party has Local / Online: Local asks for the server's address only. Tests: hub.rs `a_one_lobby_server_*`, core_host, core_player `no_code_joins_the_servers_one_party`, local-multiplayer.test.tsx.
- "the online website should allow players to join to local server ... through url": `<website>/?server=ws://192.168.1.20:6767` opens Join a party for that server, name and microphone only. The website is the Browser link base, else the site of the build's online relay. `?code=` fills a code. Test: local-multiplayer.test.tsx.
- "Local server ... should be located next to the settings": it sits at the bottom of the sidebar, above Settings. Test: local-multiplayer.test.tsx.

## 17 Dec 16:07, search and rename dubbed videos (DUB-29)

- "add search for that, allow renaming": Dubbed videos has a Search box (by name or cast), and the row menu has Rename. Renaming changes the name in the list; the folder and files keep theirs. Tests: dubbing-feedback "Search finds videos by name or cast; Rename from the menu", export.rs `a_dubbed_video_can_be_renamed_in_the_list`.

## 17 Dec 16:06, a dubbed video's menu (DUB-29)

- "Remove Show in folder from the dubbed videos list. Add context menu with available options.": the Show in folder button is gone. Right-click a row, or its ⋯ button, for Show in folder and Delete. The delete button stays. Test: dubbing-feedback "lists what you exported".

## 17 Dec 15:49, delete a dubbed video (DUB-29)

- "No way to remove dubbed videos from the list (warn that its permanent delete)": each row in Dubbed videos has a delete button. It asks "Delete <name>?" and says the folder and everything in it are deleted from the computer and it can't be undone. Delete removes the folder, its picture and its entry; only a folder the list knows can be deleted. Tests: dubbing-feedback "Delete asks first", export.rs `deleting_a_dubbed_video_removes_its_folder_picture_and_entry_but_nothing_else`.

## 17 Dec 15:18, Show in folder (DUB-29)

- "Show folder button should say Show in folder": Export's and the result screen's button now read Show in folder, like Dubbed videos. Tests: short-path "Show in folder", export, result.

## 17 Dec 15:17, Dubbed videos: picture and save date (DUB-29)

- "Dubbed videos should show a preview image and creation (save) date in the table": each export keeps a copy of the project's picture (`video-pictures/<saved>.jpg` in the app's data, shown through the asset scope), and the list shows it before the name. The Saved column reads "17 Dec 2026, 15:21". Videos exported before this have an empty frame. Tests: dubbing-feedback "shows a picture of each video", export.rs `a_dubbed_video_keeps_a_copy_of_its_picture`, `the_pictures_folder_may_be_shown`, `videos_saved_before_pictures_still_list`.

## 17 Dec 15:16, a long "Saved to" path (DUB-29)

- "saved to... notification should trim the path to certain amount of characters when its too long": Export's and the result screen's "Saved to" show at most 60 characters of the path, the drive and its end with "…" between; the whole path shows on hover. Tests: tests/ui/short-path.test.tsx.

## 17 Dec 15:11, Projects columns (DUB-29)

- "name column in Projects should be resizable": a handle on the Name header's right edge (drag, or focus it and use ← →) sets the column's width, kept between visits. In a narrow window it still gives way, so the row's buttons stay in sight. Test: projects "the Name column can be made wider or narrower".
- "columns that contain number should be justified to right, columns with string to left and time(lenth) - center": Characters and Lines sit right, Length in the middle, Name and Edited left, headers too. Test: projects "numbers sit right".

## 17 Dec 15:09, Stopping…; a steady progress bar (DUB-29)

- "the stop button doesn't do anything when generating lines (at least not immediately…)": Stop (button or menu) at once shows "Stopping…" under the name and greys out Stop until the work has stopped. Whisper only checks for Stop between its steps, so it can take a few seconds. Tests: projects "Stop shows Stopping… at once".
- "when making playback copy the progress bar should not span the edit/stop column": while the playback copy is made, an empty space keeps the Stop button's place, so the bar is the same width before and after. Test: projects "keeps the Stop button's place".

## 17 Dec 14:57, project row buttons; merge from the right-click menu (DUB-29)

- "When the lines are being generated, the x/delete/... buttons are missaligned with the rest": the progress squeezed the row's buttons. The buttons no longer shrink (`.tp` flex-shrink 0) and, while a project is worked on, its progress takes the Edited column as well. Tests: projects "keeps its buttons in line" (layout and stylesheet).
- "you should be able to merge them with right click (Merge selected) or do Merge with next line too": a line's right-click menu in the list has Merge selected (with two or more lines ticked) and Merge with next line. Merge with next line, there and on the timeline, merges only that line with the next, whatever is ticked. Tests: line-editor "Merging from a line's right-click menu".
- 15:04 "merge with next line should appear only if you have one line selected": with two or more lines ticked the menus (list and timeline) show Merge selected instead of Merge with next line.

## 17 Dec 13:18, ticks stay; a second around found lines (DUB-29)

- "When i change line in the lines editor lines table it unchecks everything": a plain click on a line (or a character) picks it and leaves the ticks alone. Tests: line-editor "Picking a row keeps the ticks".
- "after detecting a line, add a second on each side": found lines start 1 s earlier and end 1 s later, kept inside the video (`detect::pad`, `LINE_PAD_MS`). Lines found before this keep their times. Tests: detect `pad_adds_a_second_each_side_inside_the_video`, contract `found_lines_get_a_second_more_on_each_side`.

## 17 Dec 13:17, build warnings (DUB-29)

- "2 warnings when building": the Mute change left an unused `secs` in the ffmpeg adapter's `mix`. Removed. Unused code is now an error in every crate (`[workspace.lints.rust] unused = deny`, `[lints] workspace = true` in each Cargo.toml), so `pnpm test` fails on it. Test: tests/architecture/tests/lint_rule.rs.

## 17 Dec 13:02, right-click a character's timeline cell (DUB-29)

- "timeline character cell should open context menu when right clicking (on top of 3 dots button)": right-clicking the character's name cell in the editor timeline opens the same menu as its … button, at the pointer. Test: line-editor "right-clicking a character's cell".

## 17 Dec 12:58, mute the original voices in Export (DUB-29)

- "There is still no option to remove original audio completely in the dubbed parts.": Export's Mix row has a Mute switch next to the Original voices slider. With it on, the slider is greyed out and reads "Muted", and the original sound is silent wherever a take plays (volume 0 instead of the dB cut); letsdubit.json then has originalVoiceDb null. Checked in a real export: -91 dB under the take against -19 dB in the original. Tests: export "Mute takes the original voices away", ffmpeg `a_muted_original_is_silent_under_the_takes...`.

## 17 Dec 12:50, the whole tick cell ticks (DUB-29)

- "click anywhere in the checkbox column so it's easier to hit": each tick box (lines, characters, both Tick all) sits in a label that fills its cell, the row's height and its left padding. Clicking it ticks without picking the row. Tests: line-editor "tick column" (behaviour and stylesheet).

## 17 Dec 12:42, Finish early (DUB-29)

- "finish early button when dubbing (it should keep the unrecorded lines as the original)": Finish early in the Record footer (while some line has no take) asks "Finish early? N lines have no take. They keep the original voice." Finish keeps any recorded take not yet kept and goes on, as Finish does; Export already uses the original voice for lines with no take. The screen's keys rest while a dialog asks. Tests: tests/ui/finish-early.test.tsx.

## 17 Dec 12:43, ask before removing lines; plain titles (DUB-29)

- "if you remove more than 1 line at a time, show a confirmation dialog": Remove N lines (button, Delete or the timeline menu with lines ticked) asks first, listing the lines with their character chips. One line still goes without asking. Test: line-editor tick test.
- 12:49 "Do not show what lines will be removed. Just say that you are about to remove X lines.": the list is gone; it says "You're about to remove N lines."
- "Do not apply that ... rules to dialog/popup titles. Only the content.": Remove character's title is plain text again; chips stay in the text.
- Seen in my copy: chips in the line lists were bold. Not any more (stylesheet test).

## 17 Dec 12:40, character chips in every dialog (DUB-29)

- "apply this rule to any popup/confirm dialog that mentions a character": a shared `CharTag` (components/CharTag.tsx) shows a character as a chip with its colour square. Used in Remove character (title and text), Remove N characters (now lists them) and the cut dialog's list of lines that change. No other dialog names a character. Tests: line-editor, solo-editing-bugs B20, clip-cut list.

## 17 Dec 12:33, Unassigned looks like a role (DUB-29)

- "highlight unassigned ... so people know that unassigned is a role": in both Remove character dialogs, Unassigned shows with a grey square and medium weight, like a character. Tests: line-editor remove test, tests/ui/unassigned.test.ts (stylesheet rule).
- 12:35 "maybe add like a darker background too? ... its little bigger than the rest of the text": now a chip on the darker app background with a thin border, in the text's own size and weight, with a smaller square.

## 17 Dec 12:29, Unassigned everywhere (DUB-29)

- A line with no character said "Nobody" in the line list, the cut list and the Character picker, and "said by nobody" when removing a character; the timeline said "Unassigned". All say Unassigned now. Tests: tests/ui/unassigned.test.ts. A character with no player still says "Nobody yet" in the lobby (that's about players, not lines).

## 17 Dec 12:18, line editor waveform (DUB-29)

- "change to similar waveform in lines editor": the Original track draws bars like dubbing (3px wide, 1px apart, resting at 2px, each its time's loudest moment), fixed to the timeline so scrolling doesn't shimmer. Tests: tests/ui/editor-wave.test.ts.

## 17 Dec 03:52, one drop-down everywhere (DUB-29)

- "use that select component you made everywhere instead of the default one": a shared `Select` (components/Select.tsx) replaces all 8 browser selects (Project, Played by, Microphone, Quality, Characters, Spoken language, the Record character filter, the line's Character). Character options show their colour square. Tests: tests/ui/select.test.tsx, including one that fails if any screen uses `<select>` again.
- Seen in my copy: the focused option had the browser's blue ring. `.mi:focus-visible{outline:none}` (stylesheet test).

## 17 Dec, 03:51 (Jakub, DUB-29)

- **Done:** the subtitle on the dubbing tracks can't be selected.
- **Done:** starting a recording on a project with takes from before asks "Start over?": Start over deletes them, Continue keeps them, Escape backs out.
- **Done:** Dubbed videos lists every export made on this computer (newest first, while its folder exists), with Show in folder. It was an empty placeholder.
- **Done:** Original and Your take are both 160 bars across the cue, 1 px apart; your take starts all at rest and fills in as you record (replaces the 03:20 smooth shape).
- **Done:** fields have no browser focus ring; their border takes the primary colour instead.
- **Done:** primary buttons use the theme's light text in dark mode (#ECEDEF, was the design sheet's #0A1A33).
- Tests: `tests/ui/dubbing-feedback.test.tsx`, `tests/contract/core_take.rs`, export.rs inline. Checked in my copy.

## 17 Dec, 03:20 (Jakub, DUB-29)

- **Done:** editor: right-click a line (list or timeline) → Move to › New character… (named straight away; first, 03:37) or another character, each with a square in its colour (also in Merge into). The line's Character picker shows the name in plain text with a colour square, and its list does the same (03:39, 03:42; our own list, since a browser select can't draw squares).
- **Done:** Record: the take's waveform is one smooth shape placed by time, the same live and saved (it was bars that jumped about).
- **Done:** Record: the line's start and end have handles on the Subtitles track: drag them, or ← → for 0.1 s. Saved to the project. Not for players in someone else's party (the host owns the lines).
- **Done:** Record: pressing the tracks moves the playhead, during a preview too; the take carries on from there.
- **Done:** Record: Stop (Esc) shows while previewing.
- **Done:** Record: the header and Character filter stay put; only the lines scroll.
- **Done:** Record: the current line scrolls into view whenever it changes.
- **Done:** Record: a switch on the Original track mutes the original completely during your line.
- Tests: `tests/ui/record-editor-feedback.test.tsx`. Checked in my copy.
- Line detection that gets times wrong ("maybe another model can detect this"): not changed here; handles let you fix it.

## 17 Dec, 02:24 (Jakub, DUB-28)

- **Done:** pressing the arrows grabbed the window: the title (a window drag area) overlapped them, so a press in the middle of Back started a drag. The arrows now have their own 88 px and the title is centred around them. Checked with real presses at the edges and middle of each arrow in my copy: no drags. Test: `tests/ui/title-bar-back.test.tsx`. This was also the 01:34 "weird hitbox".

## 17 Dec, 02:17 (Jakub, DUB-28)

- **Done:** Back and Forward always sit side by side like a browser's; an arrow with nowhere to go is greyed out. The setup wizard keeps only its own Back. Test: `tests/ui/title-bar-back.test.tsx`.

## 17 Dec, 02:08 (Jakub, DUB-28): Back on every screen, Forward

- **Done:** a Forward button beside Back, window-button size, shown once you've gone back; hover says where it goes ("Forward to Settings"); it asks first like Back (Record, unsaved changes).
- **Checked:** Back then Forward through every screen (Projects, the editor, Dubbed videos, Host a party, Join a party, Local server, Settings, Record), in tests and with real clicks in my copy.
- **Fixed (found in that walk):** the dev app put the first screen in history twice, so Back showed on the first screen; Forward after leaving Record opened an empty Record screen. Tests: `tests/ui/title-bar-back.test.tsx`.

## 17 Dec, 02:02 (Jakub, DUB-28): editor

- **Done:** the editor's footer "Projects" back button is gone. Opening the editor is now a step in Back's history, so the title bar's Back closes it ("Back to Projects"), asking first when there are unsaved changes. Tests: `tests/ui/title-bar-back.test.tsx`.

## 17 Dec, 02:02 (Jakub, DUB-28)

- **Done:** the logo in the title bar does nothing when clicked; only the arrow goes back. Test: `tests/ui/title-bar-back.test.tsx`.
- 01:34 "weird hitbox": I couldn't reproduce it in my copy (real clicks at every edge of the arrow worked); the logo going home was likely what felt like a misplaced hitbox.

## 17 Dec, 01:19 (Jakub, DUB-28)

- **Done:** the title bar's Back is window-button size (44 by 36, full bar height, square), like Minimise, Maximise and Close.
- **Done:** hovering Back shows where it goes in the title bar ("Back to Settings"), and as its tooltip.
- **Done:** Record's footer "Host a party" button (added in DUB-26) is gone; the title bar's Back asks first and goes back. Settings' and the editor's footer back buttons were already there and stay. Tests: `tests/ui/title-bar-back.test.tsx`.

## 17 Dec, 01:20 (Jakub, DUB-27)

- **Done:** Where to host reads Singleplayer, Local, Online.
- **Done:** no note under Singleplayer. Test: `tests/ui/hosting-modes.test.tsx`.

## 17 Dec, 01:17 (Jakub, DUB-26)

- **Done:** the subtitle on the tracks uses the character's colour.
- **Done:** your take's waveform draws live while recording (also on a retake), with no box around it. Tests: `tests/ui/record-feedback.test.tsx`.

## 17 Dec, 01:14 (Jakub, DUB-26)

- **Done:** each line's status dot uses its own character's colour, not the picked line's. Test: `tests/ui/record-feedback.test.tsx`.

## 17 Dec, 00:49 (Jakub, DUB-26): Record screen

All **Done** on `feat/DUB-26-record-feedback`. Tests: `tests/ui/record-feedback.test.tsx`, `tests/contract/core_host.rs`, `wav.rs`.

- Splitters: Resize video (tracks height) and Resize line list.
- Preview plays a line before anything is recorded.
- Your take shows as a waveform in the character's colour.
- Host a party button in Record's footer; leaving asks first ("Stop dubbing?").
- Stop ends the take and keeps it (Stop during the countdown still cancels).
- Switching tabs while recording asks: dubbing alone "Stop dubbing?", hosting "End the recording?" (ends it for everyone), playing "Leave the party?".
- Up and Down arrows move between lines.
- Take start shows before the first take, its buttons off.
- The character you record is the screen's primary colour and its name shows on the video and in the list.
- Character filter on the list; Next line stays on one character, then moves to the next (the filter follows).

## 17 Dec, 00:47 (Jakub, DUB-25)

- The port field's label reads Server address. Test: `tests/ui/server-panel-feedback.test.tsx`.

## 16 Dec, 23:56 (Jakub, DUB-25)

- Simpler status icons: a circle with a check (running) or a dash (stopped).
- The Connected list has column names: Name, Connected for.
- No Interface field: the server listens on every interface.
- The port field is a mask: this computer's address (`ws://192.168.1.20:`) then the port, 6767 by default, with Copy next to it. No address field appears after starting.
- Tests: `tests/ui/server-panel-feedback.test.tsx` (fourth round), plus the changed tests; Rust unit tests for the address.

## 16 Dec, 23:32 and 23:34 (Jakub, DUB-25)

- Stop with people on the server asks in a confirm dialog who will be disconnected; with only you, it stops at once.
- The log fills the main pane; Interface, Port and Start are in the right pane, and Start turns into Stop in the same place.
- The log follows new lines unless you scrolled up.
- Clicking the party code copies it ("Code copied").
- Tests: `tests/ui/server-panel-feedback.test.tsx` (third round, Party code), plus the changed tests.

## 16 Dec, 23:06 (Jakub, DUB-25)

- New code with people connected asks in a confirm dialog: "Make a new code?", "These people will be disconnected:" and a list of them, with Make a new code and Cancel (Cancel has focus). Test: `tests/ui/lobby-server-feedback.test.tsx`.

## 16 Dec, 23:05 (Jakub, DUB-25, second round)

- Start recording has no microphone icon.
- The lobby shows no local server address; the code is centred and Copy code and New code share the full width.
- Local server tab: splitters (settings and log, left and right panes), new status icons (server-on, server-off), Stop is a plain danger button at the usual height, and an Interface field (`*` = every interface, or an IP address).
- "Opening local server locks me from picking different mode": only people in the party lock the mode and Stop; an empty party is left when you switch or stop the server.
- Back arrow in the title bar; the window's and the browser's Back and Forward move between views without reloading.
- Regression tests: `tests/ui/server-panel-feedback.test.tsx`, `tests/ui/navigation-and-modes.test.tsx`, plus the changed tests; the interface parsing has Rust unit tests.

## 16 Dec, 22:51 (Jakub, DUB-25)

- "Dub alone" is now **Start recording**, alone or not.
- Local network with the server off: Open Local server is full width; "The local server is off" is gone.
- Local network with the server on: the addresses are read-only fields under Party server.
- Starting the local server makes a code on it. **New code** (local and Online) hosts again; with people connected it first says who will be disconnected, with Make a new code and Cancel.
- Local server tab: port and the log (always shown) on the left; status, full address with Copy, a big red Stop and who is connected on the right. No explanatory lines.
- Regression tests: `tests/ui/lobby-server-feedback.test.tsx`, plus the changed DUB-22 tests.

## 16 Dec, 18:15 (Jakub, DUB-23)

| What Jakub said | Status |
|---|---|
| "it's Let's dub it! not DubParty" | Not on any screen; it was in folder, crate, Docker and exe names |
| "Yes, rename everything to let's dub it" | Done on feat/DUB-23-rename; old data, projects and settings carried over; exe description fixed. Waiting for your play test |

## 16 Dec, 17:01 (Jakub, canvas)

| Request | Status | Notes |
| --- | --- | --- |
| H4 Lobby on the design canvas: lobby panel on the wrong side | Done | Canvas H4 and P2 now put the panel on the right, like the app. The app is already guarded by ui-feedback.test.tsx "puts the lobby information in a right side panel"; the canvas lives outside the repo, so no repo test can cover it |

## 16 Dec, 16:26 (Jakub, DUB-20 to DUB-22)

| Request | Status | Notes |
| --- | --- | --- |
| IPv6 support | Built, waiting for your play test | DUB-20, [ipv6/](tasks/ipv6/) |
| Setup wizard instead of the first-launch screen, kept in step with Settings, Run setup again at the bottom of Settings | Built, waiting for your play test | DUB-21, [setup-wizard/](tasks/setup-wizard/) |
| Hosting: Alone (default), Local server tab (port, people, disconnect, logs), Online relay (URL, default from a deploy config file) | Built, waiting for your play test | DUB-22, [hosting-modes/](tasks/hosting-modes/) |
| Connection status off the sidebar, into the party tab | Built, waiting for your play test | DUB-22 |
| Then: joining a party | Not started | After DUB-22 |

## 16 Dec, 16:10 (Jakub, DUB-11)

| Request | Status | Notes |
| --- | --- | --- |
| P3 Record on the design canvas: "Your lines" should be on the right | Done | Canvas and app. record-line.test.tsx "Layout" (rec-recorded.png) |

## 16 Dec, 09:52 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Three testers on solo editing; each problem a bug task, fixed one by one | Done | 32 bugs and some questions in [bugs.md](tasks/editor-feedback/bugs.md); tests in solo-editing-bugs.test.tsx |
| Dubbing alone does not work, you cannot start the game | Not a bug in DUB-19: recording isn't built | Recording is DUB-11 (Not started); the start button is disabled for everyone and now says why. Asked Jakub whether to start DUB-11 next |
| Generate a code as its own full-width button; Dub alone is the start button, labelled by whether anyone joined | Done | host-flow.test.tsx "Lobby buttons" (lobby-buttons.png) |
| The dialog listing lines a delete changes looks bad with many lines | Done | A scrolling list, one row a line, Removed and Shortened headings, new times for shortened lines. clip-cut.test.tsx "with many lines" (delete-dialog.png) |

## 16 Dec, 02:28 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Call cutting "Delete", with 3 icons (middle, from the start, from the end) | Done | All wording in the editor (menus, timeline button, status, confirm dialog, tooltips). New icons delete-middle, delete-start, delete-end. clip-cut.test.tsx "Delete, not cut" (delete-menu.png) |
| No Move playhead here inside a selected area | Done | Also left out inside a deleted part. Same test; checked in my app |

## 16 Dec, 02:23 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Bring this part back: undo icon, call it Undo delete | Done | Menu item and the timeline button: "Undo delete", new undo icon. clip-cut.test.tsx "Undo delete, and clicks on a removed part" (undo-delete.png) |
| Clicking a removed part shouldn't move the playhead | Done | Clicks on any track, the ruler or the Original track inside a removed part leave it; outside still moves it. Same test; checked in my app |

## 16 Dec, 02:03 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| The Merge into submenu sometimes goes off the screen | Done | It measures itself: left of the menu near the right edge, moved up near the bottom, scrolls when taller than the window. line-editor.test.tsx "stays on screen"; checked in my app from the bottom character |

## 16 Dec, 02:00 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| YouTube input in the same style as the file area, border not dashed | Done | Same rule as .drop with a solid border: icon, words, then the link field. youtube-import.test.tsx "round 4" (new-youtube.png) |
| "Change link" should be "Change video" | Done | youtube-import.test.tsx |

## 16 Dec, 01:59 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Call the app "Let's dub it!" everywhere instead of DubParty | Done for everything people see and every comment/doc | Title bar, start and first-launch screens, window and page titles, product name, messages, README, CLAUDE.md, docs. app-name.test.tsx (app-name.png). Code names (crates, @dubparty packages, DUBPARTY_* settings, app id, saved-settings keys) asked about, not renamed yet |

## 16 Dec, 02:02 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| No model installed: pick from a list, then install it; don't suggest any | Done | New project lists the models with none picked; Download is for the picked one. Settings shows none in use until one is picked or downloaded. speech.rs model_tests; find-lines.test.tsx "New project without a model" (new-no-model.png) |
| Option to skip automatic generation, on by default | Done | "Find the characters and lines automatically" in New project; off needs no model and the project starts with no lines. core_speech skipping test; find-lines.test.tsx |

## 16 Dec, 01:55 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Right-click between the Person tracks, with a part picked, showed the browser's menu | Done | The space around a lane's track gives that lane's menu (Cut out first). line-editor.test.tsx "Right-click anywhere on the tracks"; checked in my app |
| No context menus but ours | Done | The browser's menu is blocked everywhere in the app, text fields included |

## 16 Dec, 01:53 (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Several models with a short description; load your own | Done | Whisper Large v3 Turbo, Small, Base (whisper.cpp files), each with a line on what it's good at; Add a model file copies a ggml .bin in. speech.rs model_tests; projects.test.tsx "Settings: choosing the model" |
| No model selection in Settings | Done | Settings lists them with radios (in use), Download and Remove per model. Download on one also makes it the one in use (settings-models.png) |
| No model name in Settings (keep the size) | Done | Name and size per row; New project names the model it needs. Replaces the 14 Dec "no model names" test |
| YouTube import: same background, no description, no Look up, grey icon | Done | Paste or Enter looks it up. youtube-import.test.tsx "YouTube panel, round 3" (new-youtube.png) |
| "Choose video" should be "Select from files" | Done | youtube-import.test.tsx; all tests renamed |

## 16 Dec, late night (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Settings has no back button | Done | Back (named after where you came from) at the bottom left; unsaved changes ask first. host-flow.test.tsx "Settings: Back" |
| Character menus: one "Merge into" item with a submenu of characters, not one "Merge into X" per character | Done | Opens on hover, click or →; ← closes it; opens leftward near the window edge. line-editor.test.tsx "Merge into submenu"; checked in my app (merge-submenu.png) |
| Host a party shouldn't start a party on opening; a "Generate a code" button does; dub alone without hosting; keep pinging the relay for the status | Done | The page shows Generate a code and Dub alone; the sidebar keeps the relay's ping status. host-flow.test.tsx "Hosting waits for a code"; checked in my app (host-a-party.png). The old DUB-15 "hosts straight away" test is replaced |

## 16 Dec, night (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Can't hear audio in the line editor | Not a bug | Jakub, 16 Dec: "I can hear the sound in line editor actually, that was my mistake" |
| The cut menu should work on every track and line in the picked part | Done | Right-click any track or line block inside it: "Cut out a to b"; in a marked cut: "Bring this part back". line-editor.test.tsx "Feedback, 16 Dec night"; checked in my app |
| Person 1, Person 2 instead of Voice 1, Voice 2 | Done | Found characters and Add both. detect.rs, core_speech, line-editor.test.tsx |
| Remove the Clip button from the video preview | Done | Button and dialog removed; the timeline does it all. line-editor.test.tsx |
| Remove the downloaded model from Settings | Done | Remove, after asking; refused while it downloads or a project is being made. speech.rs remove test, projects.test.tsx |
| Are there better models? | Answered | See the thread reply (16 Dec) |
| Why does a YouTube download say "Making an editable copy"? | Answered | See the thread reply (16 Dec) |

## 16 Dec (Jakub, DUB-19)

| Request | Status | Notes |
| --- | --- | --- |
| Ctrl+Z doesn't work on cutting the video | Done | Marking and bringing back cuts are in the undo history. line-editor.test.tsx "Feedback, 16 Dec" |
| The video pane needs a larger minimum width (controls disappear) | Done | At least 480 px (the controls need 462); the volume slider shrinks first. Checked in my app at 1280 and 1000 px wide |
| Rename can't have the same icon as Edit | Done | Rename has its own icon (text cursor) in every menu. line-editor.test.tsx |
| YouTube import should allow quality selection | Done | Quality lists the video's heights, 1080p picked at first; Retry keeps it. youtube-import.test.tsx "Quality"; yt-dlp and core_project tests; a real 5 s download at 360p came out 360 px high |

## 15 Dec, night (Jakub)

| Request | Status | Notes |
| --- | --- | --- |
| No way to bring a marked cut back before saving; select it and remove it | Done | Click it on the Original track, then "Bring back 0:10.0–0:20.0" or Delete; right-click says "Bring this part back". clip-cut.test.tsx "Bringing a cut back" |

## 15 Dec, evening (line editor, Jakub)

| Request | Status | Notes |
| --- | --- | --- |
| Dragging a block on the timeline doesn't follow when the timeline scrolls | Done | The block follows the scroll. line-editor.test.tsx "Feedback, 15 Dec evening" |
| No Apply for cuts: cut when saving, with a prompt that it can't be undone; stay in the editor | Done | Save asks "Cut this part out of the video?", then the new video is made with the editor open. clip-cut.test.tsx "Cutting, round 2"; checked in my app (save-asks.png) |
| Skip parts marked to cut in the preview | Done | clip-cut.test.tsx; checked in my app (0:04-0:08 skipped) |
| Lines in a cut part show red before saving; lines a cut crosses get a new start or end; Save says so | Done | clip-cut.test.tsx; stylesheet rule tested |
| Merging several lines keeps the one picked first, or the selected one | Done | line-editor.test.tsx |
| With several lines ticked, only the buttons that work are enabled | Done | Split and Add are disabled. line-editor.test.tsx |
| Merge characters the same way as lines | Done | Tick boxes, Ctrl+click, Shift+click, Merge N / Remove N. line-editor.test.tsx |

## 15 Dec, afternoon (Jakub and a tester)

| Request | Status | Notes |
| --- | --- | --- |
| Make a wrong time impossible in YouTube From/To | Done | Digits only, filled like a timer (130 = 1:30), kept inside the video on leaving the field. youtube-import.test.tsx "From and To (Jakub, 15 Dec afternoon)" |
| Start/end when importing from a file | Done | DUB-17. clip-cut.test.tsx; checked in my app |
| Change start/end of the clip in the line editor | Done | DUB-17: Clip button by the video. clip-cut.test.tsx; checked in my app |
| Status bar messages disappear after a while | Done | 4 s, problems 10 s. projects.test.tsx "Feedback, 15 Dec afternoon" |
| YouTube video only started downloading after the next project was made | Can't reproduce | Two real downloads in my app started at once (30 s part: 60 s to download, 2 min to ready). Asked Jakub what he saw |
| No Undo (Ctrl+Z) message | Done | "Undone (Ctrl+Y to redo)", "Redone", "Nothing to undo". line-editor.test.tsx |
| Merge: pick which lines (dialog or checkboxes for delete and merge) | Done | Tick boxes, Ctrl+click, Shift+click; Merge N / Remove N. line-editor.test.tsx |
| Tester: merge voices from the table (context menu, button) | Done | Characters: Merge button and right-click menu. line-editor.test.tsx |
| Tester: shorten the clip, cut the end off, cut parts out | Done | DUB-17 Clip dialog: several parts kept, played one after another |
| Tester: waited in the lobby forever, "finding the lines" | Done | The lobby promised lines that never came: giving characters to players (DUB-9) isn't built. It now lists the project's characters and says so. projects.test.tsx "Lobby (tester, 15 Dec)" |
| "Just add cutting option on the timeline (and let me remove parts of the video)" | Done | DUB-17: drag on the Original track, Cut out (or Delete); right-click for "Cut from the start to here" / "to the end" / "Keep this part"; Apply makes the new copy. clip-cut.test.tsx; real mouse drag checked in my app (docs/tasks/clip-cut/timeline-cut.png) |

## 15 Dec, morning (YouTube import)

| Request | Status | Notes |
| --- | --- | --- |
| YouTube import looks poor | Done | Tidier box: YouTube mark, one line of help, link and Look up on one row. Screenshot docs/tasks/youtube-import/new-project-youtube-dark.png |
| YouTube icon instead of the link icon | Done | tests/ui/youtube-import.test.tsx |
| "Can't open that video: program not found" | Explained | yt-dlp isn't on the PC yet. Now says "yt-dlp is missing. Run `pnpm sidecars`, or install yt-dlp". Waiting for the OK to fetch yt-dlp, Deno and FFmpeg |
| "Youtube link" -> "YouTube" | Done | tests/ui/youtube-import.test.tsx |
| YouTube box looks like a drop zone (dotted); make it its own design | Done | A plain panel at the same height, with the YouTube mark; round 2 tests |
| Paste button, and Ctrl+V without clicking the input | Done | Ctrl+V anywhere in New project takes a YouTube link, even on the File tab; Paste reads the clipboard through the app (the webview refuses). round 2 tests, checked in the app |
| "The tool was supposed to be installed automatically" | Done | `pnpm dev:desktop` now fetches yt-dlp, Deno and FFmpeg first (skips them once present); release builds bundle them. Fetched on Jakub's PC 15 Dec; a real 8 s part of a YouTube video imported in my copy of the app (docs/tasks/youtube-import/real-*.png) |

## 15 Dec, line editor round 5

| Request | Status | Notes |
| --- | --- | --- |
| −0.5 s button on the left of the time box, +0.5 s on the right | Done | tests/ui/line-editor.test.tsx, round 5 |
| Remove Duration from the line editor | Done | round 5 test |
| Character picker stretched to the full line | Done | round 5 test (stylesheet rule too) |
| Colours in the character picker to tell characters apart | Done | Colour square and coloured names; round 5 test |
| Ctrl+Z undoes | Done | Ctrl+Y or Ctrl+Shift+Z redoes; a drag or a burst of typing is one step; round 5 test |
| Timeline drag ends when the mouse button is let go, wherever the pointer is | Done | round 5 test; checked with a real mouse in the app |
| Loop selected line doesn't work | Done | It only worked when Play was pressed with Loop already on. Now it loops however playback starts; round 5 test, checked in the app |
| ↑ ↓ keys switch between lines | Done | In a time box they still nudge the time by 0.1 s; round 5 test |
| Remove Play line, the two up/down buttons and "Line 12 of 14" | Done | round 5 test |

## 14 Dec, late (Projects and editor round 4)

| Request | Status | Notes |
| --- | --- | --- |
| Download progress: percentage on the left, Stop as just a × icon | Done | Same order on the project rows; tests/ui/projects.test.tsx, round 4 |
| A picked video shows a small preview (picture, length, name) with Replace, at the same size as the drop zone | Done | round 4 tests (stylesheet rule for the size) |
| Don't allow picking formats the app can't use | Done | The picker only lists MP4, MOV, MKV, WEBM, AVI, M4V, and a file FFmpeg can't read is refused right away. round 4 test |
| Loading shows on the project's picture in the list | Done | Spinner over the picture; round 4 test |
| Picture stays grey until the list is refreshed | Done | It was only asked for once, before the copy was done. round 4 test, checked in the app |
| No status while the video loads, like when voices are found | Done | The row says "Making playback copy", then each step; checked in the app with a 4:42 video. If you still see no status, tell me where |
| Editor video shows the picked line, not the one playing | Done | It shows what plays now; the picked line is blue when it plays. round 4 test, checked in the app |
| +0.5 s / −0.5 s buttons for line times | Done | Moved in round 5 |

## 14 Dec, evening (Find lines round)

| Request | Status | Notes |
| --- | --- | --- |
| YouTube link in New project, with start and end marks so only that part downloads | In progress | DUB-16 (feat/DUB-16-youtube-import, commit 17cc006). Built and tested with a fake yt-dlp; yt-dlp, Deno and FFmpeg ship with the app. Real download tested 15 Dec. |
| Settings don't scroll on a small screen | Done | DUB-7 branch, regression test in tests/ui/regressions.test.ts |
| Speech model in Settings: no AI model names, just one plain name; no status | Done | Now "Lines recognition model", shows Downloaded (611 MB) or Download; regression test in tests/ui/find-lines.test.tsx |
| Keep this log | Done | This file |
| "No characters yet", "No lines yet" and "Pick a line…" styled like "No projects yet" | Done | DUB-7 branch, regression test in tests/ui/line-editor.test.tsx (round 3) |
| Find lines runs when a project is created, not in the editor; the editor opens only once it finished (0 lines is fine) | Done | New project takes the hints and needs the model; the row shows each step; no Edit until done. Tests in tests/ui/find-lines.test.tsx and tests/contract/core_speech.rs |
| "Can't find lines: can't write down the words: Generic whisper error … -6" | Done | A bug in whisper-rs's stop handling; replaced, with a regression test in client/adapters/whisper |
| No right-click menu on the video | Done | DUB-7 branch, regression test (round 3) |
| Line recognition tested with several voice actors and checked | Done | 3-voice clip: 81 of 84 words right, line times within 0.4 s, the male voice always right, the two female voices mixed up on 2–3 of 8 lines. docs/tasks/line-detection/results.md |
| "i want the accurate one" (speech model) | Done | Whisper large-v3-turbo |

## 14 Dec, line editor round 2 (DUB-8, commit 643ca93)

| Request | Status | Notes |
| --- | --- | --- |
| Sound missing after rewinding | Can't reproduce | Waiting for which project and where you clicked |
| Remove the project name field from the line editor | Done | 643ca93 |
| Splitters to resize the editor's areas | Done | 643ca93 |
| Merge lines | Done | 643ca93 (Merge with next, Split at playhead) |
| Check the design for what's missing | Done | 643ca93 (Loop line, Original waveform lane, track menu) |
| Ctrl+scroll zooms the timeline | Done | 643ca93 |
| Add and move lines on the timeline (right-click menu, drag and drop) | Done | 643ca93 |
| A picture from the video on each project row | Done | 643ca93 |
| Rename a character by clicking its name, no Rename button | Done | 643ca93 |
| Colour picker for characters | Done | 643ca93 |
| Volume control for the video | Done | 643ca93 |
| Port 1420 already in use | Done | My test copy now uses port 1520 |

## Standing rules

- Every mistake Jakub points out gets a regression test that fails without the fix.
- Ask before pushing or merging. Never commit to main or dev.
