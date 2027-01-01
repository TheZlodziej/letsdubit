# DUB-209: Play all your takes in a row

Jakub, 1 Jan: "after you finish recording it would be nice to see all of your takes in a row (maybe from progress screen?)"

## What you see

- **Play your takes** on Progress, beside Record your lines, for the host and for players. Off until one of your lines is saved. In a small window it's only its icon, and the host's messages go over the buttons.
- The bright button (Jakub, 1 Jan: "record your lines should be primary for the host too (if he has lines) and preview if he doesn't. When you record all the lines the primary should be preview and not record your lines anymore"): Record your lines while you have lines left, then Play your takes, for the host and players; on a phone they swap places. End recording is red until every line is recorded; then it is the host's bright button, not Play your takes ("when everyone finishes recording then the end recording should be primary (for host) not play your takes").
- Without lines both buttons are there, off, for the host and players (Jakub, 1 Jan: "the buttons should be the same, just disabled"), and for the host End recording is the bright one once everyone is done. Play everyone's takes was there for a moment: "We don't want to play everyone's takes, just yours so you can check quickly all your recorded lines" (Jakub, 1 Jan).
- It opens a window over Progress that plays at once: your lines with a take, in the video's order, each with its character and its words. It has Previous line, Play or Pause, Next line, one slider over all of them, and the volume. Space plays and pauses, the arrows skip 5 seconds, Escape closes.
- On a phone it's a screen of its own, opened by **Your takes** beside Record your lines: the video, the list of lines (a press plays from there), and the buttons at the bottom.
- It works before you've finished too, with the lines saved so far. A take saved before you joined from another device isn't on this one, so it's left out; with none here it says so.
- Singleplayer has no Progress: Finish opens Export, as before.

## What plays

- Each line from 1 second before it to 1 second after it. Lines closer than that play on without a jump or a repeat, and the end of a take is heard over the next line.
- As in the finished video: your take in place of the character's voice, with the background and the other voices. A line whose voices aren't split has the original 15 dB down under the take. The sliders of What you hear are only for Record.

## How

- `takesRow.ts` works out the parts, `useTakesRow.ts` plays them, `TakesPlayer.tsx` shows them.
- Three sets of media elements take turns: the line before (its take can end over this one), this line, and the next one, loaded ahead. They stay the same elements, as Safari plays only ones a press has played.
- `usePartyLines` came out of `PartyRecord`, and the player's bar out of `VideoPlayer`, so both are shared.
