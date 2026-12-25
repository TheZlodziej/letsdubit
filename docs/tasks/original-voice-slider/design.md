# DUB-136: Original's button and slider

Jakub, 25 Dec: "Can you put that icon next to the slider on the left? I also think the slider should work the other way like left is minimum sound of original character and right is max (like "How much of the original sound you want"). The button should be ON by default too (so maybe use reverse - if someone presses it - he sees the whole wavesound - maybe ue a different icon for it too...)"

- The button is left of the slider, under "Original". It has the several-people icon and is called "Show everyone's sound". Not pressed, as at first, Original shows only the character you record; pressed, everyone.
- When the line has no separate voice, everyone is shown, so the button is pressed and can't be changed.
- The slider says how much of the original voice you hear during your line: left none, right all of it. This turns around the order of 21 Dec. It still starts in the middle, so it sounds as before. Its place isn't saved anywhere, so there is nothing to convert.
- Export's Mix has the same kind of slider, "Original voices", for projects without separate voices. It ran the old way too, so it's turned around with it: left is Muted, right is 0 dB. It still starts at −15 dB.

Tests: `tests/ui/take-start-and-voice-wave.test.tsx`, `record-editor-feedback.test.tsx`, `record-without.test.tsx`, `recording-screen.test.tsx`, `export.test.tsx`, `playtest-18dec.test.tsx`.
