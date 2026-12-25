# DUB-142: Advanced settings for finding lines

Jakub, 25 Dec: "maybe this value (and others like that) should be configurable in "advanced settings" or something... (per project)?" And: "Can you also add a setting for how many characters can one line be (if its more than that then the line should be split into two, but it has to round up to nearest sentence so call it maximum line length (~about X sentences) - just do estimates). Each setting should have (i) icon that explains how the setting will affect the outcome".

Jakub, 25 Dec, after trying it, with two pictures of New project: "the (i) doesn't have to say that it's applied only when detect automatically ... I was thinking of this (picture) kind of design. right now split more/join more is joined together. I'd also like to be able the value (on numbers/time/labels) in the input not just the slider. Default limit for words should be 120 sentences. If there is long line to split, it should split it evenly not 120 - 20 but 70 - 70."

"120 sentences" is read as 120 letters: 120 sentences would never split anything.

## What you see

**Advanced**, closed at first, under Characters and Spoken language in New project and in Regenerate (All, and Characters and lines). Closed, it says how many settings are changed. Each setting is a row: an icon, the name with an (i), a line that says what it is, a slider, the value and Use default. **Reset all** in the header puts every one back.

The value can be typed: pressed, it shows only the number. Enter or leaving it keeps the number, brought into the slider's range; it can be finer than the slider (1.3 s, 130 letters). Escape puts it back. Maximum line length also has a list with No limit.

| Setting | Default | What it does |
|---|---|---|
| Similar voices | 55% alike | Two voices at least this alike are one person. From Split more to Join more |
| Shortest speaking time | 2 s | Who speaks less gets no character of their own |
| Pause that starts a new line | 1 s | Quiet for this long, and the next words are a new line |
| Maximum line time | 20 s | A line that takes longer is split evenly |
| Maximum line length | 120 letters | About 3 sentences (40 letters each). A line with more is split evenly |

- The first two only count while Characters is on Detect automatically. With a number they are greyed out.
- Letters, not characters: characters are people in this app. Spaces count.
- One rule splits for both maximums: as few lines as fit them, all about as long (140 letters become 70 and 70), always where a sentence ends. A single sentence over a maximum stays whole, and up to 20 letters next to it ("Kapujesz?") stay with it. A line isn't split after a title, an initial or a shortened word (Mr., J., np.); finding who speaks still goes by every full stop, as before.
- Lines a project already has stay as they are until they're regenerated.

The pictures were a direction (Jakub, 25 Dec, after the next one: "you should have adapted the design to what i sent you not completely copy it ... The advanced section looks nice"): the rest of New project and Regenerate look as they did, with room for Advanced and a title and buttons that stay in view while the rest scrolls. Characters is a field to type in, and says Detect automatically in grey until there is a number, also when pressed (Jakub, 25 Dec 18:46 and 19:18). Spoken language is grey too until one is picked. − and + were tried in the number fields and taken out (Jakub, 25 Dec 18:38).

Without Find the characters and lines automatically, all of these stay, greyed out, and Advanced closes. The File and YouTube switch is in the drop area's corner until there is a video, and the settings' icons are on squares as in notifications (Jakub, 25 Dec 18:25).

Regenerate is a plain window like New project: no description, no question, and the usual main button, not a red one (Jakub, 25 Dec 18:39 and 18:48).

The settings are saved with the project, only those changed. Try again uses them, and Regenerate starts with them. Projects made before this have none saved, so they get the defaults.

## How it's made

- `detect::Rules` holds the values; its `Default` is the constants in `detect.rs`, the one place for each default. `by_voice` and `script` take the rules; how voices are grouped is unchanged.
- `speech::Changes`, in `Hints`, holds what the host changed. The UI asks for the defaults (`find_defaults`) and has none of its own.
- The page's calls take one `hints` instead of a value each.
- `detect::split` splits a line. No limit is kept as 0, as nothing kept means the default.
- `AdvancedFind` is the section, `InfoTip` the (i), `ValueField` a value that can be typed.

Tests: `client/core/src/detect.rs`, `tests/contract/core_speech.rs`, `client/adapters/project-folder/src/lib.rs`, `tests/ui/advanced-find.test.tsx`.
