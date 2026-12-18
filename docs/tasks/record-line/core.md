# Core: Record a line (DUB-11)

Core sentence: A host dubbing alone can record each line on cue over the video, hear it in place of the original, and keep or redo it, so that every kept take lines up with the video and is still there after a restart.

## Acceptance criteria

AC1 Given a Lobby with no players and a project with lines, when the host presses Dub alone, then the Record screen opens with every line in time order and the first line without a kept take picked. With no lines, Dub alone is off and says "Find or add lines first".
AC2 Given a picked line in Ready, when the host presses Record or R, then the video plays from 3 seconds before the line (from 0:00 if the line starts sooner) with a 3, 2, 1 countdown that ends as the line starts, and the REC badge shows while the mic records.
AC3 Given a recording, when the line's end plus 1 second is reached, then recording stops by itself and the take shows on Your take, starting where the recording started.
AC4 Given a recording or countdown, when the host presses Stop or Esc, then nothing is kept and the screen is back in Ready for the same line.
AC5 Given a take, when the host presses Preview or Space, then the video plays from the pre-roll with the original voice quieter during the line and the take playing at its place.
AC6 Given a take, when the host presses earlier or later (, or .), then the take moves by 0.1 seconds, the offset reads e.g. "+0.10 s" in amber, Reset brings it to "+0.00 s" in green, and Preview uses the moved take.
AC7 Given a take, when the host presses Retake or R, then a new recording replaces it after it finishes.
AC8 Given a take, when the host presses Next line or Enter, then the take is kept (tick in the list, "n of m kept" goes up) and the next line without a kept take is picked; on the last one the button reads Finish and goes back to the Lobby.
AC9 Given any line, when the host presses Leave for later or L, then the line shows the red flag and the next line is picked; keeping a take for it removes the flag.
AC10 Given kept takes, when the app is closed and opened again and the host presses Dub alone, then the same takes, offsets, ticks and flags are there.
AC11 Given a blocked or missing mic, when the Record screen is open, then Record is off and the footer says the mic is blocked or missing, with a link to Settings.
AC12 Given a kept take whose line is later moved in the editor, when the host opens Dub alone, then that line says "Times changed, record again"; a deleted line's take is gone.
AC13 Given the Record screen, when compared with P3 Record on the design canvas in light and dark, at the smallest window, then layout, text and colours match, except the listed sheet changes (title "Dub alone", no Party section).

## In scope

Record screen for the host alone; Dub alone button turned on; takes saved with the project; mic recording through the app's own microphone interface; preview mix in the player (volume of the original, take playback at an offset).

## Deferred to backlog

Players recording (DUB-10, DUB-12); settings for pre-roll, countdown and tail; latency calibration; several takes per line to pick from later; echo removal or a headphones check; dragging the take on the track (only the buttons move it); "Quiet take" hint; custom beep sounds; export of takes (DUB-13).

## Modules touched (rough)

client/core (takes in the project, line picking and keep logic, timing math, sound format); client/ui (features/record, lobby Dub alone, ports for mic recording, take storage and playback mix); client/ui adapters (browser mic recorder, tauri take storage); desktop composition root.
