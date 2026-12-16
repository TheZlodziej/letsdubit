# Design: Record a line (DUB-11)

Who: host dubbing alone first (desktop app). Players get the same screen later, with DUB-10 and DUB-12.
Problem: "I pressed Dub alone and nothing happens. I want to say each line over the video, hear how it sounds, and redo it until it fits."

## Flows

1. Start: in the Lobby with nobody else in it, the host presses Dub alone. It is on when the project has at least one line. The Record screen opens with every line of the project in "Your lines", in time order, the first line without a take picked.
2. Ready: the video stands at the picked line. Its subtitle shows on the video and on the Subtitles track. Original shows the line's sound, Your take says "Not recorded". The footer shows the clock, the mic level, Leave for later (L), Record (R), and Preview and Next line switched off.
3. Record (R): the video jumps 3 seconds before the line and plays with its sound (pre-roll). A 3, 2, 1 countdown sits over the video and ends as the line starts. The mic records from the end of the countdown. During the line the original voice is quieter so the host can hear the timing but the take is not drowned. A red REC badge shows on the video and the level meter moves.
4. Auto-stop: recording stops by itself 1 second after the line ends. The take appears on Your take, lined up where it was said.
5. Listen: Preview (Space) plays from the pre-roll with the take in place of the original voice. Take start has earlier and later buttons (, and .) that move the take by 0.1 seconds, and Reset. The offset shows green at +0.00 s and amber otherwise.
6. Keep or retry: Retake (R) records again and replaces the take. Next line (Enter) keeps the take and picks the next line without a kept take. On the last line the button reads Finish and returns to the Lobby.
7. Leave for later (L) flags the line red in the list and moves on; the flag goes when a take is kept.
8. Any line can be picked from the list at any time, kept or not, to hear or redo it.
9. Coming back: closing the screen or the app keeps every kept take. Opening Dub alone again shows the kept ticks and the "n of m kept" count.

Edge flows:
- Stop (Esc) during countdown or recording: nothing is kept, the screen goes back to Ready for that line.
- Mic blocked or missing: Record is off and the footer says why, with a link to Settings (the same wording as the Settings mic test).
- A recording that captured silence (level never above the floor): the take is still kept as recorded; the list says "Quiet take" so the host can redo it.
- A line too close to the video start for a full pre-roll: the pre-roll starts at 0:00 and the countdown is shorter.
- The line is changed in the editor after its take was kept (new start or end, or deleted): a moved line shows "Times changed, record again" and keeps the old take until replaced; a deleted line drops its take.
- Unsaved editor changes when pressing Dub alone: the same "Save changes?" question as leaving the editor.

## Screens and states

- P3 Record (design canvas), used by the host alone. "Your lines" is on the right of the video (Jakub, 16 Dec). States from the canvas: ready, countdown, recording, recorded, and last line (Finish).
- Differences from the canvas, added to the sheet as "P3 Record, dubbing alone" and "…, mic blocked" (16 Dec):
  - The title bar reads "Dub alone" instead of "Lobby KXR-428"; the sidebar has no Party section (there is no code).
  - Empty: a project with no lines never gets here (Dub alone is off and says "Find or add lines first").
  - Error: "Couldn't save the take" in the footer, the take stays on screen and Next line tries again.
  - Mic blocked footer state (the canvas shows it only on Join).

## What it touches

- Project data: a take per line (the recording, its offset, kept or not) and the left-for-later flag, saved with the project so they survive a restart.
- Network messages: none. Solo recording stays on the host's computer. DUB-12 sends takes to the host when players record.
- Adapters: microphone (record a take and get its sound back, not only a test clip), project storage (save and load takes), video playback (seek, play from a time, change the original's volume).
- Platform specifics: mic permission in the app's web view on Windows, macOS (microphone usage text) and Linux; the recording format each web view gives must be turned into the app's own sound format before saving.

## Open questions

- Pre-roll 3 s, countdown 3, 2, 1, stop 1 s after the line: fixed for now. Settings for them are deferred to the backlog.
- Original voice during the line: quieter, not muted. Answered by the canvas (Original dims while recording).
- Headphones: not checked. A one-line tip under the footer the first time. Echo removal is deferred.
- Latency calibration and several takes per line to pick from later: deferred (workflow doc example).
- Players recording on their own computers: deferred to DUB-10 and DUB-12, which reuse this screen.
