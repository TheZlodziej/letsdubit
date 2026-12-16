# DUB-26: Record screen feedback (Jakub, 17 Dec 00:49)

Branched from `feat/DUB-25-lobby-server-feedback` (it changes the same App navigation); it merges into dev after DUB-25.

1. **Splitters:** between the video and the tracks, and between the main area and the line list.
2. **Play before recording:** Preview works with no take: it plays the line's cue (pre-roll, line, tail) without recording.
3. **Your take as a waveform** in the character's colour, like the Original track. `TakesPort.waveform(project, line)`: 50 loudness bytes a second (desktop: read from the take's WAV in core; a player's in-memory takes: from the recording).
4. **Back to Host a party** from Record, and
6. **Leaving Record asks first:**
   - Dubbing alone: "Stop dubbing?" A take being recorded is lost; kept takes stay in the project.
   - Hosting a party that records: "End the recording?" Recording ends for everyone (new `HostSession::stop_recording`, `HostPort.endRecording`).
   - A player while the party records: "Leave the party?" (`PlayerPort.leave`).
5. **Stop ends the take and saves it** (it threw the take away). Stop during the countdown still cancels.
7. **Up and Down arrows** move between lines in the list.
8. **Take start** buttons always show; they are off until there is a take.
9. **The character you record:** its colour is the screen's primary colour, so it changes when the next line is another character's; its name shows on the video and in the list.
10. **One character at a time:** a Character filter above the list (All, or one character). Next line goes to the same character's next line first, then the next character's; with a character picked, the filter moves along.

![Record with a take](record.png)

![Leaving asks](leave.png)
