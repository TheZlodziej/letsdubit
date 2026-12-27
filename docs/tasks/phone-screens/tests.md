# DUB-197: Tests

`tests/ui/phone-screens.test.tsx`, on a made-up phone (`tests/ui/fakes/phone.ts`):

- **Join a party**: no microphone, and a blocked one doesn't stop joining; one server address field with its default and Paste; why it failed.
- **Lobby**: who is waited for, the cast, the grey Settings; the people with my name, Test mic and Hear myself in one part; only Record your lines once recording is on; Back asks then.
- **Record**: five buttons, both drawers, a part for each thing in More, only Stop during a take, a blocked microphone.
- **Progress and Result**: what is left, who is waited for, the video's controls from the start, its percentage, Download.
- **Notifications**: only under the bell, also after the window gets wider.
- **Found on a real phone**: a drawer pulled down closes and doesn't refresh the page; opening one never scrolls the page; a cleared take right after Retake, only in More; Not recorded at the right of Your take.
- **Layout**: `100dvh`, 44 px buttons, drawers that scroll; a wide window keeps its own screens.

`tests/ui/release-mic.test.tsx`: on a phone the microphone is on only for a take, Test mic and Hear myself.

The other `tests/ui` files keep the wide screens as they were.

Checked by eye in Chromium at 390x711, 375x573 and 844x326 (what the browser's bars leave of the canvas's sizes), dark and light.
