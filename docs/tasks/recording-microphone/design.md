# DUB-123: recording and the microphone

Findings 6, 7, 13, 47, 48, 49, 55, 120, 178 and 179 of the tests of 24 December. Jakub, 24 Dec: "1. do not detect silent takes. you can just give notification but thats it. do the rest".

## Takes

| Finding | Before | Now |
| --- | --- | --- |
| 6 | A take from a muted microphone read Recorded, and nothing said it had no sound | It still counts as recorded. A notification says "No sound in this take. Is your microphone muted?" |
| 7 | A take on a line left for later wasn't used in the video | Recording the line, or going back to a previous take, removes the mark. A recorded line that is marked again keeps its take: Finish, Finish early and leaving a party's Record keep it |
| 48 | After a reload or a rejoin, a player's kept lines read as not recorded | Everything is back: the take, its waveform and sound, the previous takes, Take start and lines left for later. See below |
| 49 | Finish came while lines were still left for later | Next line goes to each of them first, once. Next line and Finish also work on them without a take |

## Microphone

| Finding | Before | Now |
| --- | --- | --- |
| 13 | With the picked microphone gone, nothing could be recorded and the list was off | The default one is used, and the picked one again once it's plugged in. The pick stays saved. The list is off only when there is nothing to pick |
| 120 | A microphone that went away once made every later take empty, in silence | It's opened again, or the default one. What was said until then is the take, and the status bar says "The microphone was disconnected." In the countdown nothing is saved. With no microphone left it says so, and goes on when one is plugged in. A take without any sound data is never saved: the status bar says "The microphone gave no sound, so there is no take." |
| 178 | The microphone picked in Record wasn't the lobby's and Settings' until a restart | It's one pick for all. In the browser, Record and the lobby no longer have the microphone open at once |

## Keys and countdown

| Finding | Before | Now |
| --- | --- | --- |
| 47 | R, Space, Enter and L stopped after a click on a line, the slider, the box or the list | They rest only while typing or in an open list. The slider keeps its arrows. A control reached with Tab keeps its own Space and Enter |
| 179 | The keys worked behind Finish early? after a click beside it | They rest behind every question |
| 55 | Stop just as the countdown ended said "Unable to decode audio data" | Under 0.3 s of sound is a take called off: nothing saved, nothing said |

## A player's takes after a reload

Jakub, 25 Dec, after trying it: "it shows that the line is done but i cant see it in previous takes and i dont see the waveform (when i refresh page and rejoin the lobby after i record). Also, it only saves when I actually press next line."

Then, after the first fix sent each take to the host at once: "it accepted the line when I refreshed ... you should resume on the take you left ... keep the audio without actually accepting the line".

- Stop saves the take on the player's device only. The host gets it, counts it and uses it once the line is kept: with Next line or Finish, when the player leaves Record with Back, or when the host ends the recording while the player is in Record. A reload keeps nothing.
- After a reload Record opens on the line it was on, with its takes as they were: a line not kept is still not kept, a kept one still is.
- If the host ends the recording after a reload, before the player is back in Record, a take that wasn't kept isn't used: the line keeps the original voice.
- The takes are kept on the player's own device (`TakeShelf`, IndexedDB in the browser and in the desktop app) under the party's code, the game's number and the line. The host counts games from a random number, so another party's takes never come back. A new game removes the last one's; anything left goes after two days.
- `unsent` in the player's view names the lines whose kept take the host doesn't have yet. After a reload only those are sent again.
- On another device or in another browser the takes aren't there. The host still names the lines it has (`kept_lines`): they read Kept, without the sound. The same goes for a browser that refuses storage.

An older host or player ignores `kept_lines`: then it is as before.

Tests: `tests/ui/recording-microphone.test.tsx`, `tests/ui/takes-after-reload.test.tsx`, `tests/contract/core_take.rs`, `core_host.rs`, `core_player.rs`, and the JSON codec's own.
