# Tasks

The next key is the highest key below plus one. Keys are never reused.

| Key | Task | Status | Branch | Docs |
| --- | --- | --- | --- | --- |
| DUB-1 | Project skeleton | Ready to merge | feat/DUB-1-project-skeleton | [project-skeleton/](project-skeleton/) |
| DUB-2 | Relay skeleton: relay in Docker, server compose, HTTPS, setup guide | Ready to merge | feat/DUB-2-relay-skeleton | [relay-skeleton/](relay-skeleton/) |
| DUB-3 | Shared protocol: messages, envelope, 256 KB chunking | Ready to merge | feat/DUB-3-shared-protocol | [shared-protocol/](shared-protocol/) |
| DUB-4 | Host creates a lobby and gets a code (desktop host) | Ready to merge | feat/DUB-4-host-lobby | [host-lobby/](host-lobby/) |
| DUB-5 | Players join by code with a unique name, rejoin keeps the place (desktop and browser) | Ready to merge | feat/DUB-5-player-join | [player-join/](player-join/) |
| DUB-6 | Import a video and make the playback proxy | Ready to merge | feat/DUB-6-video-import | [video-import/](video-import/) |
| DUB-7 | Detect lines and characters (speech-to-text, speakers) | Gameplay test (G3) | feat/DUB-7-line-detection | [line-detection/](line-detection/) |
| DUB-8 | Line editor | In progress | feat/DUB-8-line-editor | [line-editor/](line-editor/) |
| DUB-9 | Assign characters to players | G3 | feat/DUB-9-cast | [cast/](cast/) |
| DUB-10 | Send line clips to players, My lines screen | G3 | feat/DUB-10-clips | [clips/](clips/) |
| DUB-11 | Record a line: countdown, pre-roll, auto-stop, keep or retry (host alone first) | Gameplay test (G3) | feat/DUB-11-record-line | [record-line/](record-line/) |
| DUB-12 | Send takes to the host, progress for everyone | G3 | feat/DUB-12-takes | [takes/](takes/) |
| DUB-13 | Export with ducking, export folder, subtitles | G3 | feat/DUB-13-export | [export/](export/) |
| DUB-14 | Share the result with every player, watch-result screen | G3 | feat/DUB-14-result | [result/](result/) |
| DUB-15 | UI feedback: settings mic, lobby side panel, remove players, host tab, join layout | Ready to merge | feat/DUB-15-ui-feedback | [ui-feedback/](ui-feedback/) |
| DUB-16 | New project from a YouTube link (part only), with yt-dlp, Deno and FFmpeg bundled | Gameplay test (G3) | feat/DUB-16-youtube-import | [youtube-import/](youtube-import/) |
| DUB-17 | Keep only parts of the video: From/To for files, clip start, end and cuts in the line editor | Gameplay test (G3) | feat/DUB-17-clip-cut | [clip-cut/](clip-cut/) |
| DUB-18 | Fix the 15 Dec review findings (verify each, regression test, fix) | In progress | feat/DUB-18-review-fixes | [review-fixes/](review-fixes/) |
| DUB-19 | Editor feedback, 16 Dec: undo cuts, video pane width, Rename icon, YouTube quality | Gameplay test (G3) | feat/DUB-19-editor-feedback | [editor-feedback/](editor-feedback/) |
| DUB-20 | IPv6: relay and local server listen on IPv6 and IPv4, bracketed addresses accepted | Gameplay test (G3) | feat/DUB-20-ipv6 | [ipv6/](ipv6/) |
| DUB-21 | Setup wizard replaces first launch; Run setup again in Settings | Gameplay test (G3) | feat/DUB-21-setup-wizard | [setup-wizard/](setup-wizard/) |
| DUB-22 | Where to host: alone, local server tab (port, people, logs) or online relay; status moves to the party tab | Gameplay test (G3) | feat/DUB-22-hosting-modes | [hosting-modes/](hosting-modes/) |
| DUB-23 | Rename everything to Let's dub it!, carrying saved data, projects and settings over | Gameplay test (G3) | feat/DUB-23-rename | [rename/](rename/) |
| DUB-24 | Join a party on any server: Party server field (local address or online) | G3 | feat/DUB-24-join-server | [join-server/](join-server/) |
| DUB-25 | Lobby and Local server feedback: Start recording, read-only addresses, codes made on start and regenerated, Local server tab redesign | G3 (play-checked 16 Dec) | feat/DUB-25-lobby-server-feedback | [lobby-server-feedback/](lobby-server-feedback/) |
| DUB-26 | Record screen feedback: splitters, play before recording, take waveform, leave with a warning, Stop keeps the take, arrow keys, character colour and filter | G3 (play-checked 17 Dec) | feat/DUB-26-record-feedback | [record-feedback/](record-feedback/) |
| DUB-27 | Lobby mode names: Singleplayer, Local, Online; no note under Singleplayer | G3 (tests only: text change) | feat/DUB-27-lobby-mode-names | [lobby-mode-names/](lobby-mode-names/) |
| DUB-28 | Title bar Back: window-button size, hover shows where it goes; Record footer back removed | G3 (play-checked 17 Dec) | feat/DUB-28-title-bar-back | [title-bar-back/](title-bar-back/) |
| DUB-29 | Record, editor, export and library feedback: Move to, live waveform, own drop-downs, Finish early, Mute original, merge and tick fixes, a second around found lines, Projects columns and Stopping…, Dubbed videos picture, date, menu, search, rename and delete | G3 (play-checked 17 Dec) | feat/DUB-29-record-editor-feedback | [record-editor-feedback/](record-editor-feedback/) |
| DUB-30 | Laughs and sighs found as their own lines to dub (Whisper writes the sound tags); a character's lines under 3 s apart joined; sentences kept by whoever starts them | G3 (Jakub tried it 17 Dec) | feat/DUB-30-laughs-and-sighs | [laughs-and-sighs/](laughs-and-sighs/) |
| DUB-31 | Local multiplayer: one lobby per local server and no code, Local / Online on Join, website ?server= and ?code= links, the local server hosts the web app over self-signed https, Local server next to Settings | G3 (play-checked 17 Dec) | feat/DUB-31-local-multiplayer | [local-multiplayer/](local-multiplayer/) |
| DUB-32 | One name for one action: lines list says Remove line; a test fails on synonym labels; consistency check in the workflow | G3 (tests: label change) | feat/DUB-32-consistent-names | [consistent-names/](consistent-names/) |
| DUB-33 | Raspberry Pi deploy: Pi compose on port 8080 behind a Cloudflare Tunnel, ARM64 images to ghcr.io, deploy over SSH through the tunnel after CI on main and dev, one server each (8080, 8081) | Gameplay test | feat/DUB-33-pi-deploy | [pi-deploy/](pi-deploy/) |
| DUB-34 | Desktop builds for Windows, macOS and Linux pointing at the branch's server, published as GitHub Releases `desktop-latest` (main) and `desktop-dev` (dev) on every push that passes CI | CI | claude/project-thread-0km9hq | [desktop-releases/](desktop-releases/) |
| DUB-35 | Join a party redesign: browser form like the setup wizard, desktop form centred, mic Try again, wizard steps as dashes | Gameplay test (G3) | feat/DUB-35-join-redesign | [join-redesign/](join-redesign/) |
| DUB-36 | One Party screen: Host, Join and Singleplayer as three cards, one lobby layout for all three, Local server opened from Party | G3 (played 19 Dec) | claude/project-thread-wxpwu7 | [party-modes/](party-modes/) |
| DUB-37 | Update the desktop app from inside the app: signed update files and latest.json in each release, Update available dialog on start | Plan (G2) | claude/project-thread-bgq4wn | [desktop-updates/](desktop-updates/) |
| DUB-38 | Players start on Progress, Back from dubbing goes there, a lost character's lines go, Back stays out of a finished game | G3 (played in my copy 18 Dec) | feat/DUB-38-player-progress | [player-progress/](player-progress/) |
| DUB-39 | Play-test feedback 17 Dec: table alignment, time in export names, N left, Finish your takes, mic while dubbing, players' waveform, export taken back while re-exporting, pieces sent a window at a time so nobody is dropped | G3 | feat/DUB-33-playtest-feedback | [playtest-feedback/](playtest-feedback/) |
| DUB-40 | Online play through the relay: played end to end; table, lobby and code-button gaps; rejoin gets all clips again. Real server deploy waits | G3 (played in my copy 18 Dec) | feat/DUB-34-online-play | [online-play/](online-play/) |
| DUB-41 | One Record your lines button for the host and players, beside everyone's progress | G3 (played in my copy 18 Dec) | feat/DUB-35-one-record-button | [one-record-button/](one-record-button/) |
| DUB-42 | Take stats at the end: takes per character and who took the most, on Export and Result | G3 (played in my copy 18 Dec) | feat/DUB-36-take-stats | [take-stats/](take-stats/) |
| DUB-43 | Play test 18 Dec: one link style, hosting settings locked, Finish, End recording asks, stats, steady Export, one slider, overlaps stay audible | G2 (tests pass) | feat/DUB-37-playtest-2 | [playtest-2/](playtest-2/) |
| DUB-44 | Installed desktop apps serve the web Join app from Local server: every installer bundles the built web app | CI | claude/project-thread-8wo7jt | [bundled-web/](bundled-web/) |
| DUB-45 | A player who leaves is never shown as away: the relay no longer drops a player whose connection closed before it read their Leave (macOS test failure on PR 9) | CI | feat/DUB-45-player-leave-race | [player-leave-race/](player-leave-race/) |
| DUB-46 | Only branches named with their DUB key are pushed: rule in CLAUDE.md, README and the workflow | Merged (docs only) | feat/DUB-46-branch-names | [CLAUDE.md](../../CLAUDE.md) |
| DUB-47 | Every error is red, and in the status bar where there is one | G2 (tests pass) | fix/DUB-47-red-errors | [red-errors/](red-errors/) |
| DUB-48 | The installed app makes playback copies, clips and exports with the FFmpeg it ships | G2 (tests pass) | fix/DUB-48-shipped-ffmpeg | [shipped-ffmpeg/](shipped-ffmpeg/) |
| DUB-49 | The next game waits until everyone is back in the lobby | G2 (tests pass) | feat/DUB-49-back-in-lobby | [back-in-lobby/](back-in-lobby/) |
| DUB-50 | A local party and its server are one: Host party starts it, closing either closes both | G2 (tests pass) | feat/DUB-50-local-party-server | [local-party-server/](local-party-server/) |
| DUB-54 | Play test 20 Dec: a player's Record shows each character's colour and filter, the live take waveform matches the saved one, Progress counts every take | G2 (tests pass) | fix/DUB-54-party-record-fixes | [party-record-fixes/](party-record-fixes/) |
| DUB-65 | One progress bar while a new project is prepared: each stage gets a rough share, so it goes from 0 to 100 once | CI | feat/DUB-65-one-progress-bar | [one-progress-bar/](one-progress-bar/) |
| DUB-51 | Projects and Library (was Dubbed videos) show dates the same way ("17 Dec 2026, 15:07"), and both have a Size column (disk space) | G2 (tests pass) | feat/DUB-51-dates-and-size | [dates-and-size/](dates-and-size/) |
| DUB-52 | Project files: Export project and Import project as .dubit zips, opened from the file manager, with their own file icon | G2 (tests pass) | feat/DUB-52-project-files | [project-files/](project-files/) |
| DUB-53 | Keyboard shortcuts in the line editor: Delete, copy, cut, paste, tick all, Esc, save, Mod+click on the timeline, the platform's own keys | G2 (tests pass) | feat/DUB-53-editor-shortcuts | [editor-shortcuts/](editor-shortcuts/) |
| DUB-55 | Players save the party's project: the host ticks Players can save the project on Export, players get the .dubit from Result with Download | G2 (tests pass) | feat/DUB-55-player-save | [player-save/](player-save/) |
| DUB-56 | Mute single voices in the original: voices split from music and effects, Original voice gets a take per line (overlaps split by speaker), Export lays down takes over the background, Mute per character | Gameplay test (G3) | feat/DUB-56-voice-split | [voice-split/](voice-split/) |
| DUB-58 | Folder pickers (projects folder, export folder) open at the folder in use, and Export's says "Export folder" | G2 (tests pass) | feat/DUB-58-pickers-start-here | [pickers-start-here/](pickers-start-here/) |
| DUB-59 | Library folder in Settings, Storage: where Export puts dubbed videos; Change can move the dubbed videos along; in the setup wizard too. Settings values copy on click | G2 (tests pass) | feat/DUB-59-library-folder | [library-folder/](library-folder/) |
| DUB-60 | Character and line ids are UUIDs: Find lines makes them, the core keeps its own id type, older projects' v1/l1 ids read as fixed UUIDs | CI (tests pass) | feat/DUB-60-uuid-ids | [uuid-ids/](uuid-ids/) |
| DUB-57 | Hear and see the split voices in the editor: each line's wave from its original take, hear one character alone | G2 (tests pass) | feat/DUB-57-editor-voices | [editor-voices/](editor-voices/) |
| DUB-61 | Who says which line: voices are joined by voice print into the number of characters you give, and each sentence goes to who it sounds like, so fast talk without pauses is split right | G2 (tests pass) | feat/DUB-61-speaker-recognition | [speaker-grouping/](speaker-grouping/) |
| DUB-62 | The host leaving a game before its end cancels it: asked first, its takes go, and every player (desktop and browser) goes back to the lobby, not to Result | G2 (tests pass) | feat/DUB-62-cancel-game | [cancel-game/](cancel-game/) |
| DUB-63 | Lines editor and list polish: Follow playhead option, Merge selected (N) for ticked characters, a bar under the video, Save pauses the video, Making the voices covers only the editor and shows in Projects, one column colour in Projects and Library | G2 (tests pass) | feat/DUB-63-editor-polish | [editor-polish/](editor-polish/) |
| DUB-64 | Takes as loud as the original voice they replace, with a Normalize loudness checkbox beside Take start; a line too long ends at its last full sentence, never in the middle of one | G2 (tests pass) | feat/DUB-64-match-loudness | [match-loudness/](match-loudness/) |
| DUB-66 | A player's downloads go into Library (the zip unzipped into the Library folder) and Projects (the project imported), and a dialog says which tab has them | G2 (tests pass) | feat/DUB-66-saved-to-tabs | [saved-to-tabs/](saved-to-tabs/) |
| DUB-67 | The editor needs every model first: with any missing (after an update), Edit covers the editor with Download until they are here, then brings the project up to date | G2 (tests pass) | fix/DUB-67-models-before-editing | [models-before-editing/](models-before-editing/) |
| DUB-68 | Stop a copy while it runs: a project that says Copying files…, and Moving projects or Moving videos to another drive | Implementing | feat/DUB-68-stop-copying | [stop-copying/](stop-copying/) |
| DUB-69 | The Mac app can use the microphone: it says why it wants it, and is signed for it | G2 (tests pass) | fix/DUB-69-macos-microphone | [macos-microphone/](macos-microphone/) |
| DUB-70 | 1.0.0 prerelease: only the newest features, without unused code or support for older versions | Implementing | chore/DUB-70-1.0.0-prerelease | [prerelease-1.0.0/](prerelease-1.0.0/) |
| DUB-71 | Stop reading data from versions before 1.0.0: the old app name, ids that aren't UUIDs, older voice splits, "Updating project" | CI | chore/DUB-71-drop-old-data | [drop-old-data/](drop-old-data/) |
| DUB-72 | Party messages and page calls always say everything: nothing is filled in for older versions | CI | chore/DUB-72-drop-old-messages | [drop-old-messages/](drop-old-messages/) |
| DUB-73 | Remove code, page calls and styles nothing uses | CI | chore/DUB-73-unused-code | [unused-code/](unused-code/) |
| DUB-74 | Versions for saved files and parties, so a later change is one step added to a list | CI | feat/DUB-74-data-versions | [data-versions/](data-versions/) |
| DUB-75 | Simpler, shared and faster code, with no feature changes | Gameplay test | refactor/DUB-75-simplify | [simplify/](simplify/) |
| DUB-76 | Code written more than once becomes one function | Gameplay test | refactor/DUB-76-shared-code | [simplify/](simplify/) |
| DUB-77 | Faster algorithms: voices, files sent to players, project files | Gameplay test | perf/DUB-77-faster-algorithms | [simplify/](simplify/) |
| DUB-78 | The editor draws only what changed while the video plays | Gameplay test | perf/DUB-78-editor-redraws | [simplify/](simplify/) |
| DUB-79 | Each game's takes are in a temp folder of its own, named with the game's UUID, and go when the game ends | G2 (tests pass) | feat/DUB-79-game-folders | [game-folders/](game-folders/) |
| DUB-80 | Watch dubbed videos in Library: a click on a row plays it, with Previous and Next video; one player with the app's own bar there, in Export and in Result | CI | feat/DUB-80-watch-in-library | [watch-in-library/](watch-in-library/) |
| DUB-81 | Redesign of the whole app: one set of colours, type, corners and icons, notifications in the top bar, own colours in Settings | CI | feat/DUB-81-redesign | [redesign/](redesign/) |
| DUB-82 | A double-click on a row in Library opens the video, not a click | CI | feat/DUB-82-library-double-click | [library-double-click/](library-double-click/) |
| DUB-83 | Dropping a .dubit file on Projects imports it | CI | feat/DUB-83-drop-project-file | [drop-project-file/](drop-project-file/) |
| DUB-84 | Timeline: clear ends on every line, and picking a part of the video on every track | CI | feat/DUB-84-timeline-edges-selection | [timeline-edges-selection/](timeline-edges-selection/) |
| DUB-85 | Ask before removing a player from the party | CI | feat/DUB-85-confirm-kick | [confirm-kick/](confirm-kick/) |
| DUB-86 | The models unpack on any PC: the app unpacks them itself, not with the system's tar | CI | fix/DUB-86-unpack-models | [unpack-models/](unpack-models/) |
| DUB-87 | Recording: Retake shows the new take, the original voice slider before the first take, waveforms that show speech, Record again in words, Hear myself after changing the microphone | CI | fix/DUB-87-recording-screen | [recording-screen/](recording-screen/) |
| DUB-88 | Lines editor: Duplicate, and a picked part selects its lines, with one menu to move, duplicate, merge or remove them | CI | feat/DUB-88-range-actions | [range-actions/](range-actions/) |
| DUB-89 | A player downloads the dubbed video and the project once, until the host makes a new one; Leave party and Close lobby are red | CI | feat/DUB-89-download-once | [download-once/](download-once/) |
| DUB-90 | YouTube links work in the macOS app: yt-dlp, Deno and FFmpeg ship inside it | CI | fix/DUB-90-mac-youtube | [mac-youtube/](mac-youtube/) |
| DUB-92 | The microphone is off while the app or the page isn't focused | CI | feat/DUB-92-release-mic | [release-mic/](release-mic/) |
| DUB-91 | The Mac's own close, minimise and zoom buttons instead of drawn ones, and the sidebar's button beside Back and Forward there | CI | feat/DUB-91-mac-window-controls | [mac-window-controls/](mac-window-controls/) |
| DUB-94 | No line editing in a game: Record has no Line start and Line end handles | CI | fix/DUB-94-no-line-editing-in-game | [no-line-editing-in-game/](no-line-editing-in-game/) |
| DUB-95 | Waveform bars on the dub screen keep one width: a narrow window shows fewer of them | CI | fix/DUB-95-waveform-bar-width | [waveform-bar-width/](waveform-bar-width/) |
| DUB-96 | Drop-downs and menus stay inside the window, with a scrollbar when there is no room for every item | CI | fix/DUB-96-menus-on-screen | [menus-on-screen/](menus-on-screen/) |
| DUB-98 | Default microphone is an option wherever a microphone is picked, so you can go back to it | CI | fix/DUB-98-default-microphone | [default-microphone/](default-microphone/) |
| DUB-97 | Normalize loudness stays checked, also in a project without the sound its lines were found in | CI | fix/DUB-97-normalize-loudness | [normalize-loudness/](normalize-loudness/) |
| DUB-99 | Testing the microphone: Record, Stop, then Play and Reset; the recording's time is the button's fill, Hear myself and the playback never sound together | CI | feat/DUB-99-mic-test | [mic-test/](mic-test/) |
| DUB-93 | Go back to a previous take: a line keeps its current take and 5 previous ones, in a Takes menu with Preview on each | CI | feat/DUB-93-previous-takes | [previous-takes/](previous-takes/) |
| DUB-100 | The countdown before recording is always 3 seconds, also when there is no video before the line | CI | fix/DUB-100-full-countdown | [full-countdown/](full-countdown/) |
| DUB-101 | Found lines of one character join when they are less than 1 second apart (was 3) | CI | fix/DUB-101-one-second-gap | [one-second-gap/](one-second-gap/) |
| DUB-103 | The line editor marks characters with no lines, so they can be removed | CI | feat/DUB-103-no-lines-mark | [no-lines-mark/](no-lines-mark/) |
| DUB-105 | The microphone is let go when you leave the microphone test in Settings or setup | CI | fix/DUB-105-release-microphone | [release-microphone/](release-microphone/) |
| DUB-106 | Lines editor: only icons on the buttons in a small window, no Split or Duplicate in the table, and pressing a line on the timeline keeps a playhead that's on it | CI | feat/DUB-106-lines-editor-controls | [lines-editor-controls/](lines-editor-controls/) |
| DUB-107 | The server address in a lobby stays on one line, whatever the IPv4 address and port | CI | fix/DUB-107-address-one-line | [address-one-line/](address-one-line/) |
| DUB-108 | The microphone test and Hear myself play on both speakers, also when the microphone comes in on one side | CI | fix/DUB-108-mic-test-both-speakers | [mic-both-speakers/](mic-both-speakers/) |
| DUB-109 | Ticking Follow playhead scrolls the timeline to the playhead at once, without playing the video | CI | fix/DUB-109-follow-playhead-at-once | [follow-playhead-at-once/](follow-playhead-at-once/) |
| DUB-110 | Projects don't keep files nothing uses: the sound without a character's voice, and old original takes | CI | fix/DUB-110-unused-sounds | [unused-sounds/](unused-sounds/) |
| DUB-102 | Voices are made again only when you ask: projects that need it are marked and can't be used, and right-click has Regenerate for characters and lines, voices or all | CI | feat/DUB-102-regenerate | [regenerate/](regenerate/) |
| DUB-104 | One dialog at a time in the lines editor: saving a deleted part no longer stacks two progress dialogs | CI | fix/DUB-104-one-dialog | [one-dialog/](one-dialog/) |
| DUB-112 | In Projects, Edit stays beside Delete, after the progress bar, while a project's voices are made; what's off doesn't highlight | CI | fix/DUB-112-edit-icon-after-progress | [edit-icon-after-progress/](edit-icon-after-progress/) |
| DUB-111 | Splitting voices is faster: the Mac's GPU for the music, two overlaps at once, and a cut keeps the voices | CI | feat/DUB-111-faster-voices | [faster-voices/](faster-voices/) |
| DUB-113 | After cuts, the sound and the picture stay in step with the lines | CI | fix/DUB-113-sound-drift | [sound-drift/](sound-drift/) |
| DUB-115 | When a party ends, players aren't left waiting for a video, and the next party starts in its lobby | CI | fix/DUB-115-party-over | [party-over/](party-over/) |
| DUB-116 | Join a Local party by the address exactly as the lobby shows it, in the app and on the website | CI | fix/DUB-116-address-as-shown | [address-as-shown/](address-as-shown/) |
| DUB-118 | Every party starts with Keep original voice, and friends from the last one get their clips again | CI | fix/DUB-118-new-party-cast | [new-party-cast/](new-party-cast/) |
| DUB-114 | Closing the window asks first when takes or a party would be lost, also with Alt+F4 and ⌘Q | CI | fix/DUB-114-ask-before-closing | [ask-before-closing/](ask-before-closing/) |
| DUB-117 | The Linux app finds characters and lines without closing | CI | fix/DUB-117-linux-speech-crash | [linux-speech-crash/](linux-speech-crash/) |
| DUB-119 | Exporting: asks before it ends a recording, waits for takes on their way, keeps the last export until the new one is done, is remembered on Result, runs one at a time and needs little memory | CI | fix/DUB-119-export-fixes | [export-fixes/](export-fixes/) |
| DUB-120 | Result: Files can always be seen and scrolled, no Most takes, players see the downloads from the start (off until ready), and a browser can download again | CI | fix/DUB-120-result-page | [result-page/](result-page/) |
| DUB-121 | Parties survive a lost connection: kept takes and files arrive after it, the buttons work on a hung network, the cast is right, and Stop and Project don't throw a game away | CI | fix/DUB-121-lost-connections | [lost-connections/](lost-connections/) |
| DUB-122 | The project is locked while it's recorded; lines edited in the lobby reach the players with a new clip; the dub stays in step when a video's sound starts late or has gaps | CI | fix/DUB-122-edited-lines | [edited-lines/](edited-lines/) |
| DUB-123 | Recording and the microphone: takes on lines left for later are used, kept lines stay kept after a reload, those left for later come back before Finish, a microphone that goes away is replaced, one pick everywhere, and the keys work after a click | CI | fix/DUB-123-recording-microphone | [recording-microphone/](recording-microphone/) |
| DUB-124 | Making and managing projects: one running copy of the app, videos without sound or with an odd height work, progress and Stopping stay after leaving Projects, Try again keeps the choices, submenus stay open on the way to them | CI | fix/DUB-124-making-projects | [making-projects/](making-projects/) |
| DUB-125 | The browser's Join a party shows the whole server address in Safari, not 192.168.18.21… | CI | fix/DUB-125-full-address | [full-address/](full-address/) |
| DUB-126 | Line editor: Remove line and Character act on the right lines, Ctrl+S takes what is being typed, a new line has the cursor in Text, a deleted part leaves lines and playhead where the question says, and In, Out and Text fit | CI | fix/DUB-126-line-editor | [line-editor-fixes/](line-editor-fixes/) |
| DUB-127 | The finished video and Result: original voices are whole, also where two people talk at once; the cast is the game's own; a destination is for one game; nothing half-made is left; the next game waits for the export; the player can be read in the light look; Play in the Exported message works | CI | fix/DUB-127-finished-video | [finished-video/](finished-video/) |
| DUB-128 | Record: Take start moves the take at once in Preview, also before the video's start in the dubbed video; Original shows only the character you record, with a button for everyone | CI | fix/DUB-128-take-start-and-voice-wave | [take-start-and-voice-wave/](take-start-and-voice-wave/) |
| DUB-129 | Joining a party: a blocked microphone says how to allow it, Back stays in the lobby, a broken link says so, Join another party clears the code, the code is taken out of a pasted link, and a removed player is told | CI | fix/DUB-129-joining-a-party | [joining-a-party/](joining-a-party/) |
| DUB-130 | Regenerate, Voices also makes the original voices of older projects whole, keeping their lines and names; a short word over someone's line no longer takes that line's voice with it | CI | fix/DUB-130-older-projects-voices | [older-projects-voices/](older-projects-voices/) |
| DUB-131 | Progress shows the nicknames of the lobby: the host's new one, and one a player is still typing when the recording starts | CI | fix/DUB-131-new-nicknames | [new-nicknames/](new-nicknames/) |
| DUB-132 | A laptop's own microphone with headphones plugged in: the list of microphones follows what is plugged in | CI | fix/DUB-132-laptop-microphone | [laptop-microphone/](laptop-microphone/) |
| DUB-133 | People in a quick exchange are told apart: characters are found from the voice of each sentence, not from the diarization's voices | CI | fix/DUB-133-polish-voices | [polish-voices/](polish-voices/) |
| DUB-134 | Finish early is under the lines in Record, always there alone and for a party's host, and asks first while lines are missing, the players' too | CI | feat/DUB-134-finish-early-below-lines | [finish-early-below-lines/](finish-early-below-lines/) |
| DUB-135 | The number of characters can be typed and the spoken language is any the speech model knows, with a search box; both also in Regenerate, each with Clear and Use default back to Detect automatically | CI | feat/DUB-135-language-and-people | [language-and-people/](language-and-people/) |
| DUB-136 | Record: the button for everyone's sound is left of the Original slider and off at first; the slider's left is the least of the original voice and its right the most, in Export's Mix too | CI | fix/DUB-136-original-voice-slider | [original-voice-slider/](original-voice-slider/) |
| DUB-137 | The bar under a screen redraws only when its messages stop or start fitting, not after every frame of Record | CI | fix/DUB-137-status-bar-updates | [status-bar-updates/](status-bar-updates/) |
| DUB-138 | The lobby and Progress say what is going on: why a button is grey, who is still recording, when the host is back in the lobby and when the video is ready; Disconnect asks first | CI | fix/DUB-138-clearer-lobby | [clearer-lobby/](clearer-lobby/) |
| DUB-140 | Regenerate, Voices in an older project keeps a line's last words with its own character when the turns of voice give them to the next speaker | CI | fix/DUB-140-end-of-an-old-line | [end-of-an-old-line/](end-of-an-old-line/) |
| DUB-141 | A project's menu says Play instead of Host party, with the sidebar's gamepad icon | CI | fix/DUB-141-play-in-project-menu | [play-in-project-menu/](play-in-project-menu/) |
| DUB-142 | Advanced settings for finding lines, saved with each project: similar voices, shortest time a person speaks, the pause that starts a line, and a line's maximum time and length, each with an (i) and Use default | CI | fix/DUB-142-advanced-design | [advanced-find/](advanced-find/) |
| DUB-143 | A short beep on each number of the countdown before a take, silent when the recording starts | CI | feat/DUB-143-countdown-beeps | [countdown-beeps/](countdown-beeps/) |
| DUB-144 | Notifications appear at the top right, just under the bell, on every screen, and never over the bell's open list | CI | fix/DUB-144-notifications-top-right | [notifications-top-right/](notifications-top-right/) |
| DUB-145 | Damaged files no longer close the app or hide projects and dubbed videos; the folders change only on Finish, and never under a game or lobby | CI | fix/DUB-145-damaged-files | [damaged-files/](damaged-files/) |
| DUB-146 | Update available shows what's new: the release's description on GitHub, which starts as the What's new section of the merged pull request | CI | feat/DUB-146-whats-new | [whats-new/](whats-new/) |
| DUB-147 | The names in the lines editor's timeline: their column can be resized and keeps its width, and a cut-off name shows in full on hover | CI | fix/DUB-147-names-in-timeline | [names-in-timeline/](names-in-timeline/) |
| DUB-148 | Takes stay when a game goes wrong: the server gone, a crash, a full disk, a broken microphone, a friend who left | CI | fix/DUB-148-keep-takes | [games-gone-wrong/](games-gone-wrong/) |
| DUB-149 | New project and Projects: a dead model download ends, Stop is quick, the bar keeps moving, a wrong link, part or file says so at once, Voices out of date opens Regenerate, a missing folder is said | CI | fix/DUB-149-new-project-and-projects | [new-project-and-projects/](new-project-and-projects/) |
| DUB-150 | Update available shows the download's percentage once, next to the bar | CI | fix/DUB-150-percentage-once | [percentage-once/](percentage-once/) |
| DUB-153 | Stop ends the speech models' work at once, quitting while one runs is safe, and Regenerate voices has a Stop | CI | fix/DUB-153-stop-ends-the-work | [stop-ends-the-work/](stop-ends-the-work/) |

DUB-39 to DUB-43 were made as DUB-33 to DUB-37, keys that other work also took (renumbered 19 Dec). Their branches, commits, docs, tests and comments still say the old key: 33 is 39, 34 is 40, 35 is 41, 36 is 42, 37 is 43. DUB-35 (join redesign) and DUB-37 (desktop updates) are on their own branches.
