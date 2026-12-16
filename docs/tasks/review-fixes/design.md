# Design: fix the review findings (DUB-18)

Asked by Jakub on 15 Dec: "Verify if they are not false positives (find reproduction path) and fix them one by one. Rebuild docker if its out of date too."

## How

- Each finding below is checked first: a test that fails on the current code is its reproduction path (a UI test, a core contract test, or a relay test). If it can't be reproduced, it is marked **Not a bug** with the reason, and nothing changes.
- Then it is fixed in its own commit `fix(DUB-18): …`, and the test stays as the regression test.
- Design mismatches (38–43) that no decision explains are brought to Jakub before changing the look.
- The Docker web client was rebuilt on 15 Dec at 22:19 (it was from 14 Dec 00:44). It is rebuilt again at the end with the fixes; the relay image already matches the code.
- Status of each finding is kept in [status.md](status.md).

## Findings

## High: broken or loses data

1. **Try again kills recoverable projects.** [app] A YouTube project interrupted while finding lines (or a file project whose source file moved) becomes "Can't read this video" on Try again, with only Delete left, although original.mp4 and proxy.mp4 are in the folder. `retry_import`/`finish_import` copy from the source again, and the download was already deleted (`client/core/src/project.rs:221, 240-242, 259`). Also: Try again forgets the hints (`main.rs:536`, `Hints::default()`).
2. **Clip dialog shows the parts from when the editor opened.** [app, found by 3 reviewers] After a cut (Save or Clip), reopening Clip shows the old parts; "Keep these parts" silently brings cut video back and moves lines again. `EditorScreen.tsx:534` passes `project`, not `live`.
3. **A failed cut is reported as "Saved; the cut parts are gone".** [app] The error event carries state Ready, the editor checks state before `error`; the marked cuts are cleared, and the Projects row hides errors on Ready rows. `main.rs:501-516`, `EditorScreen.tsx:66-75`, `ProjectsView.tsx:157-159`.
4. **A later cut shortens lines that cross an earlier join.** [app] Line crossing the 6 s join (5.02–7.0 s), cut far away at 0:30, line saved as 5.02–6.0 s; the Save dialog didn't warn. Related: widening parts with Clip stretches a line across restored video (8–12 s becomes 8–42 s). `client/core/src/clip.rs:90-102`; preview logic `cuts.ts:213` only looks at new cuts.
5. **Removing a disconnected player doesn't stick.** [app] When their connection returns they rejoin as a new player and never see "The host removed you". `server/relay/src/rooms/hub.rs` `kick()` only notifies live connections; `client/core/src/player.rs` rejoins.
6. **After a party you joined ends, you can't see your own hosted lobby.** [app] Host a party / Lobby shows "The party ended." until restart, while sidebar says "Party PSG-426". `App.tsx` lobby case checks `inLobby(player)` (includes "ended") before `hosting`.
7. **Speech model download loses its state and can run twice.** [app] Leave Settings at 10% and return: it shows Download again while the download keeps going; pressing again starts a second writer on the same `.part` file and resets Stop. `SpeechModel.tsx:12-29`, `main.rs:611-624`.
8. **Browser player on a phone (375 px) doesn't fit.** [app] Sidebar starts open at 200 px, lobby side panel fixed 360 px: mic picker and People cut off, code field 44 px wide, sideways scroll. `Sidebar.tsx`, `.lobby` in `app.css`.

## Medium: wrong behaviour

Projects and New project
9. **Rows can get stuck busy** ("Making playback copy 0%") because the command's reply lands after its own final event and overwrites it; same for create, link import and recut (editor overlay never clears). [app] `ProjectsView.tsx:69, 119-120`, `EditorScreen.tsx:65-67`.
10. **Downloads and line finding can't be stopped, and busy projects can't be deleted.** [code] Only restarting the app ends a hung yt-dlp. `ProjectsView.tsx:189`, `main.rs:542`.
11. **Half-written download reused after a crash** (`--no-part` + `needs_download` false when the file exists). [code, plausible] `yt-dlp/src/lib.rs:169`.
12. **YouTube title over 80 characters (or with a tab) is refused** as the default name with "Use 80 characters or fewer" when you typed nothing; file names aren't checked at all. [code] `NewProjectDialog.tsx:144`, `project.rs:67`.
13. **"Plays for" adds overlapping parts** (0:40 shown, real result 0:30); overlaps aren't flagged. [app] `ClipDialog.tsx:33`.
14. **Small window breaks Projects and New project.** [app] At 760×520 Create project/Cancel are off-screen; at 760 px wide project names vanish (Name column shrinks to 0). (Below the 960 min window size, so only matters for the web build or if the minimum changes.)

Line editor
15. **Clicking into an In/Out box and leaving changes the time** (rounds to 0.1 s, adds an undo step, marks "Not saved"). [app] `EditorScreen.tsx:614-619`.
16. **With a search active, "Tick all" ticks hidden lines and Remove deletes them** (Remove 10 with 2 visible). [app] `EditorScreen.tsx:437-438`.
17. **Arrow keys on the table splitter also change the selected line.** [app] `EditorScreen.tsx:316`.
18. **Selected line isn't scrolled into view; timeline doesn't follow the playhead.** [app]
19. **Editor layout breaks at 900×600**: lines list 0 px tall, video bar's time/Clip/volume off-screen (fixed panel sizes from localStorage). [app]
20. **Duplicate character names are only refused at Save**, and the error stays after undo. [app] `EditorScreen.tsx:188-197`.
21. **Save dialog can mislead about lines in leftover bits under 1 s** (they're removed, dialog says kept). [code] `cuts.ts:204`.
22. **Keyboard edits still work while the new video is being made**, then get overwritten. [code]

Party
23. **Host a party while joined to someone else's party creates a hidden lobby** with no message. [app] `App.tsx` `goNow("host")`.
24. **Host can join a party (even their own) and lose their lobby view** with no way back except closing the app. [app]
25. **Joining another party while in one does nothing and says nothing.** [app]
26. **Players can't leave; a closed browser tab keeps its place forever** and counts toward the 8. [app] `PlayerPort.leave()` never called; relay never expires disconnected players.
27. **A player can take the host's name** ("Jakub (host)" and "jakub (you)"). [app] `hub.rs` `join()`.
28. **Docker web client on :8080 is stale** (built 14 Dec 00:44), so removed browser players still see the party in the sidebar there; current source is fine. [app]

Settings and shell
29. **Renaming yourself in Settings mid-party**: the host sees the new name, players keep the old one; "Can't reach the relay at …" shows the new URL, not the one in use. [app] `LobbyScreen.tsx:58, 100`.
30. **Browser link base can't be cleared**, and saving any setting writes the debug default `http://localhost:8080` into profile.json. [app] `main.rs:117-128`.
31. **Desktop mic help text talks about "this site" and "reload the page".** [code] `MicPanel.tsx:15-19`.
32. **Mic choice is saved instantly**, skipping Settings Save and the Leave check. [code] `useMic.ts:40-43`.

Design system and build
33. **Hard-coded colours outside tokens.css** (editor stage, close button hover `#E5303F` is light-only, menu shadow, character palette in `script.ts:5` with no light/dark variants), and tokens.css has no spacing/radius/size tokens, so 150+ inline px values. `tests/ui/tokens.test.ts` doesn't catch literals. [code]
34. **Editor rows, timeline blocks and character names don't get Geist** (`Geist,sans-serif` but only "Geist Variable" is registered). [app] `app.css:153, 178, 204`.
35. **Docker installer build ships without yt-dlp, Deno and FFmpeg** (no sidecars config). [code] `deploy/desktop-build/Dockerfile:66, 76`.
36. **`pnpm dev:desktop` may ignore the fetched FFmpeg** (dev file name doesn't match), falling back to PATH. [code, plausible] `main.rs` `ffmpeg_dir()`.
37. **sidecars.mjs downloads unpinned "latest" binaries with no checksum check.** [code] `scripts/sidecars.mjs:23-29, 61`.

## Design mismatches with no later decision found (check whether intended)
38. Projects Characters column shows a number; canvas shows one coloured dot per character.
39. Settings: canvas is single column with a Models folder row, relay reachability dot, sunken Computer ID field; app is two columns without them, group called "Audio".
40. New project hints: canvas has "Don't detect, I'll add them" and "Spoken language in the video".
41. Dubbed videos: canvas has a Search toolbar (maybe waits for DUB-14).
42. Timeline playhead hidden behind the ruler, no triangle head (canvas has both).
43. Player lobby People has no "Name / Device" header; host's has one.

## Low: polish
- ClipTime rounds down to whole seconds just by tabbing through (61.5 s → 61.0 s).
- Loop mode ignores cuts; Play line inside a cut plays nothing.
- Recut isn't all-or-nothing (video swapped before script/letsdubit.json saved); two quick recuts can both start; `speech.wav` not removed after a cut.
- Clip success says "the cut parts are gone" when nothing was cut.
- "Writing down what is said 0%" stands still ~27 s on short clips.
- Search with no match shows a blank list.
- YouTube link error shows under Characters/Language; Paste is a second blue primary button.
- Delete confirm says "The video you picked stays where it is" for YouTube projects; Delete tooltip wrong while downloading.
- Unfinished/Unreadable rows show a blank thumbnail; busy progress box spills into the Edited column.
- From/To shared between File and YouTube tabs; Add part only after the last part.
- Download errors lost after restart ("Unfinished: try again" with no reason).
- Merge status names the wrong line number; Ctrl+Z doesn't remove cut marks; empty undo steps from rename/colour drag; drag lane 32 vs 33 px; overlapping blocks hide each other; ↑/↓ includes searched-out lines; lane menu has no Remove and no merge status; "says 1 lines".
- Welcome: no red border on invalid fields, Name not focused; dialogs don't trap focus; ClipDialog isn't a form (Enter, focus, Escape while busy).
- "Host a party" and "Lobby" icons look alike when the sidebar is collapsed; Clip, Cut out and Split share one icon.
- Lobby empty Cast text asks to pick a project when there are none.
- Save errors show Rust Debug text ("Name(Empty)"); missing/wrong aria-describedby on Settings and Welcome; colour span aria-label without role.
- No "Connecting…" while the socket connects (up to 10 s); reconnecting host keeps green dots and live Remove buttons; two differently worded "can't reach" messages; joining while host is away shows "the host (host)"; lowercase join-link codes unformatted; ended screen title still "Lobby XNT-452".
- Desktop player leaving the lobby page never sends mic-not-ready; mic open while one is pending leaks a stream; Test mic stops repeatedly; failed mic open stays on "Asking for your microphone…".
- `.btn`/`.pri` defined twice in app.css; mixed radii 6/4/3 px.
- Saved-file `version` never checked on load; ids from the UI joined into paths unchecked (low risk).
- Docs: feedback-log rows out of date (cutting now on Save; YouTube row still In progress); tasks.md says DUB-8 In progress; "port 1520" row has no test and the e2e still uses 1420.
