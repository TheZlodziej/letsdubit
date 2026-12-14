# Results: Find lines (DUB-7)

## The test clip

47 seconds, three voices, 11 lines with known text and times (`truth.json`, made with Windows text-to-speech):
Zira (female, US), David (male, US) and Paulina (female, a Polish voice reading English). Gaps between lines are 0.3 to 1.2 s.
Run in my copy of the desktop app: New project, no hints (characters and language detected).

## What it found

Found 3 characters and 11 lines in 50 s on Jakub's PC (copy 2 s, writing down 40 s, voices 6 s).

| Said (who, when) | Found | Right? |
| --- | --- | --- |
| Zira 1.0–4.8 "Engineer, the ship is losing power. What happened?" | Voice 1, 1.3–4.7, same text | Yes |
| David 5.4–8.4 "The main reactor overheated while we were crossing the storm." | Voice 2, 5.5–8.3, same text | Yes |
| Zira 8.9–11.1 "Can you fix it before we reach the station?" | Voice 3, 9.0–11.0, same text | Wrong voice (Paulina's) |
| Paulina 11.8–17.6 "Warning. Core temperature is rising. Please evacuate the engine room." | Voice 3, 12.2–17.6, same text | Yes |
| David 18.0–22.2 "Quiet, robot. I need two minutes and a bigger wrench." | Voice 2, 18.3–22.1, same text | Yes |
| Paulina 22.8–26.0 "I do not have hands. I cannot hold a wrench." | Voice 3, with Zira's next line joined on; "I" heard as "You" | Voice right, two words wrong |
| Zira 26.3–28.9 "Then open the cooling valves and stay out of his way." | (joined to the line above) | Wrong voice |
| Paulina 29.7–33.0 "Opening valves. Temperature is falling." | Voice 3, same text | Yes |
| David 33.5–36.2 "There. The reactor is stable again." | Voice 2, same text | Yes |
| Zira 36.8–40.6 "Good work, both of you. Set a course for home." | Voice 3 for "Good work, both of", Voice 1 for the rest | Split between voices |
| Zira 41.8–43.4 "And somebody make some coffee." | Voice 1, "makes" | Yes, one word off |

- **Words:** 3 wrong out of 84 (the Polish voice's "I" heard as "You" twice, "make" as "makes").
- **Line times:** every line starts and ends within 0.4 s of the speech.
- **Voices:** David (the only male voice) is right on all 3 of his lines. The two female voices are told apart on 6 of their 8 lines; Zira was taken for Paulina on 2 lines and part of a third. Telling it "Exactly 3" characters gives the same result.
- With the robot made from David's voice pitched down instead of Paulina, the robot and David came out as one voice: two takes of the same synthetic voice are too alike.

## Fixed on the way

- "Generic whisper error … -6": whisper-rs 0.16's safe abort callback reads its closure as the wrong type, so whisper.cpp stopped at random. Replaced with a plain callback on the stop flag (regression test in client/adapters/whisper).
- Lines began with the last word of the line before: whisper's own word times were off at sentence starts. Word times now come from DTW (the model's attention), which put them right.
- 47 s took 9.5 minutes: the cmake crate dropped /O2 when building whisper.cpp with MSVC. `.cargo/whisper-msvc.cmake` puts it back; now 40 s.
- The app would not link: sherpa-onnx's Windows libraries use the static C runtime. Windows builds now link it statically (`.cargo/config.toml`).

## Screens

- screens/new-project-hints-dark.png: New project with Characters and Spoken language
- screens/row-finding-dark.png: the row while lines are found (no Edit yet)
- screens/editor-found-dark.png, editor-found-light.png: the editor with the found lines
- screens/settings-small-window.png: Settings in a 520 px tall window, scrolled to Lines recognition

## Checks

- `pnpm test`: see the commit.
- Building needs CMake and LLVM (for whisper.cpp), as design.md says.
