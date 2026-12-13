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
