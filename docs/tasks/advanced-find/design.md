# DUB-142: Advanced settings for finding lines

Jakub, 25 Dec: "maybe this value (and others like that) should be configurable in "advanced settings" or something... (per project)?" And: "Can you also add a setting for how many characters can one line be (if its more than that then the line should be split into two, but it has to round up to nearest sentence so call it maximum line length (~about X sentences) - just do estimates). Each setting should have (i) icon that explains how the setting will affect the outcome".

## What you see

**Advanced**, closed at first, under Characters and Spoken language in New project and in Regenerate (All, and Characters and lines). Closed, it says how many settings are changed. Each setting is a slider with its value, an (i) that explains it, and Use default.

| Setting | Default | What it does |
|---|---|---|
| Similar voices | 55% alike | Two voices at least this alike are one person. From Split more to Join more |
| Shortest speaking time | 2 s | Who speaks less gets no character of their own |
| Pause that starts a new line | 1 s | Quiet for this long, and the next words are a new line |
| Maximum line time | 20 s | The line ends at its last full sentence before this |
| Maximum line length | No limit | In letters, with an estimate in sentences (40 letters each). The line ends with the sentence that reaches it |

- The first two only count while Characters is on Detect automatically. With a number they are off, and a note says why.
- Letters, not characters: characters are people in this app. Spaces count.
- The two maximums work together: whichever comes first ends the line. Time rounds down to a sentence end, length rounds up. A sentence is never cut.
- No limit is the default for the length, as there was none before: untouched settings find the same lines as before.

The settings are saved with the project, only those changed. Try again uses them, and Regenerate starts with them. Projects made before this have none saved, so they get the defaults.

## How it's made

- `detect::Rules` holds the values; its `Default` is the constants in `detect.rs`, the one place for each default. `by_voice` and `script` take the rules; how voices are grouped is unchanged.
- `speech::Changes`, in `Hints`, holds what the host changed. The UI asks for the defaults (`find_defaults`) and has none of its own.
- The page's calls take one `hints` instead of a value each.
- `AdvancedFind` is the section, `InfoTip` the (i).

Tests: `client/core/src/detect.rs`, `tests/contract/core_speech.rs`, `client/adapters/project-folder/src/lib.rs`, `tests/ui/advanced-find.test.tsx`.
