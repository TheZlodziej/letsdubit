# Results: UI feedback

Run 2026-12-13 on Windows 11: relay and web client in Docker, host and desktop player as two debug desktop apps, browser player in headless Edge. Mics were fake test devices.

| Check | Covers | Result | Notes |
| --- | --- | --- | --- |
| tests/ui (100, 8 new) | AC1-AC5 | pass | |
| core_host (12) | AC2 | pass | remove sends Kick |
| Lobby from three seats | AC1 | pass | screens/fb-h4-*, fb-desk-lobby-*, fb-web-lobby-*: cast left, code and people right, no status words, no printed URL |
| Remove a player | AC2 | pass | the host removed Ola; the host's list dropped her and the browser showed "The host removed you from the party." (screens/fb-web-removed.png) |
| Host a party tab | AC3 | pass | screens/fb-host-* |
| Join a party layout | AC4 | pass | screens/fb-desk-join-*, fb-web-join-* |
| Settings microphone | AC5 | pass | meter lit to 20 of 20 on the fake device's beeps (screens/fb-settings-*) |
| Browser meter | AC6 | not verified | headless Edge's fake mic gives silence, so the meter could not move there. The fix resumes audio on the first click or key, as browsers require |
| Empty states | AC7 | pass | screens/fb-projects-*: centred, greyed |

## Regression tests for mistakes Jakub pointed out

Each fails when its fix is undone (checked by breaking each fix).

| Mistake | Test |
| --- | --- |
| Primary buttons grey | tests/ui/regressions.test.ts "primary buttons are blue" |
| Empty lists not centred or greyed | regressions "empty lists are centred and greyed out" |
| Web app mic meter still | regressions "the web app's mic meter moves" |
| Host showed Connected, not Mic ready | tests/contract/core_player.rs "starting_a_new_join_keeps_the_mic_status" (logic moved from the desktop root into PlayerSession::start) |
| Host-away message at the top of the browser lobby | regressions "connection problems show at the bottom, not the top" (screens/away-browser-dark.png) |
| No way to hear your mic | regressions "microphone preview: record and play back, or hear yourself live" (screens/desk-testmic-*.png; recorded 2 s and played it back in the desktop app and in Edge) |
| A test beep kept playing (my test browser had Hear myself on) | regressions "no mic sound plays unless you start it" |
| Sidebar said Offline until a lobby was made | tests/ui/relay-status.test.tsx (the app pings the relay from launch; checked on desktop and in Edge: Connected at launch, Offline when the relay stopped, Connected when it came back) |
| Join a party did not match the app, too much space between inputs | regressions "Join a party matches Settings" and "the microphone picker is as tall as the other fields" (screens/join-dark.png, join-web-light.png) |
| Host a party tab needed a button press | regressions "the Host a party tab hosts straight away" (screens/host-tab-dark.png) |
| Copy browser link gave the relay websocket address | core_profile "join_links_follow_the_shared_cases" (bare relay gives no link), core_host "a_bare_relay_gives_no_browser_link_unless_built_with_a_join_page", regressions "Copy browser link never copies the relay websocket address". The join page is set at build time (LETSDUBIT_WEB_URL, build-desktop -WebUrl); debug builds use http://localhost:8080 (checked: http://localhost:8080/j/RWC-234) |
| Computer ID looked editable, no Regenerate | regressions "shows the computer ID as text you can't edit, with Regenerate"; core profile "regenerate_gives_a_new_computer_id_and_keeps_the_rest" |
| Join a party had section names it did not need | regressions "Join a party is a short list of fields with no section names" (screens/join-plain-light.png) |
| Settings section titles did not stand out, fields too spread out | regressions "Settings sections: title on the left, the fields under it on the right" (screens/settings-sections-*.png); copy checked with the avoid-ai-writing detector (score 0) |
| Regenerate did nothing (old exe without the command; the error was swallowed) | regressions "Regenerate says what went wrong instead of doing nothing"; checked in a rebuilt app: new ID shown, "New computer ID made" in the status bar |
| Computer ID should be a UUID | core profile "first_save_makes_a_computer_id_and_later_saves_keep_it" (v4 UUID) |
| Settings needed Save and a warning before leaving unsaved changes | regressions "Settings has a Save button and asks before leaving" (screens/leave-dialog-dark.png) |
| Copying the code broke the lobby layout | regressions "Copying the code keeps the lobby layout; the status bar says Copied" (screens/lobby-copied-dark.png) |
| Browser link base should be a setting, defaulting to the web app on dev | regressions "Copy browser link base is a setting, filled in from the build"; core_profile "browser_link_bases_follow_the_shared_cases"; core_host "changing_the_link_base_updates_an_open_party" (screens/settings-linkbase-*.png; link http://localhost:8080/j/UVD-225) |
| Settings opened to nothing (new page, older desktop build without the link base) | regressions "Settings opens even when the saved profile has no browser link base" |
| Leaving right after Save still asked "Leave without saving?" | regressions "Leaving Settings right after Save does not ask"; e2e desktop-app |
| The leave dialog covered the title bar, so the window could not be moved | regressions "The leave dialog leaves the title bar free" (screens/leave-dialog-titlebar-dark.png) |
| Tests never ran the real app | e2e desktop-app: builds the desktop exe, starts it with an older saved profile, opens every tab, saves Settings and leaves, and fails on any page error |
| Feature test found: link base kept its slash, prompt right after Save, removed player saw Offline and the party, host had no connection status | regressions "trailing slash", "still in progress", "sidebar shows the relay", "host's status bar says when the connection drops"; see feature-test.md |
| Lobby layout, statuses, URL, removing, host tab, join layout, settings mic | tests/ui/ui-feedback.test.tsx |
