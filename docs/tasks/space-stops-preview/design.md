# DUB-186: Space stops the preview

Jakub, 26 Dec: "pausing the preview should also be space button (not escape)".

- In Record, Space starts the Preview and Space stops it, as the Stop button does: the playhead goes back to the line. Stop shows Space during a Preview.
- Escape no longer does anything to a Preview. It still stops the countdown and the recording, and asks to finish early while nothing plays.
- With the Takes menu open, Space stops the take in Preview wherever the focus is, and Escape closes the menu. With nothing playing, Space presses the button it's on, as before.
- Holding Space doesn't start and stop over and over.
- Settings, About: "Start or stop the preview" for Space and "Stop recording or finish early" for Esc, in both languages.

Tests: `tests/ui/space-stops-preview.test.tsx`.
