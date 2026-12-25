# DUB-135: Any number of characters, and every language

Jakub, 25 Dec: "The number of people selection should allow for either "detect automatically" or input a number. the language slection should contain all model's supported language and should have search box. Add clear and undo button which sets detect automatically for both."

## What you see

The same two fields wherever lines are found: New project, and Regenerate (All, and Characters and lines), which could only detect both until now.

- **Characters**: type a number, 1 to 40 (the most a project can have). Empty is Detect automatically, and says so.
- **Spoken language**: a list with a search box over every language the speech model knows, by name, with Detect automatically on top. Typing narrows it, Enter picks the first one, the arrow keys move.
- **Clear and Use default** in each field: both put it back to Detect automatically. Clear is there while something is chosen. "Undo" is read as the app's revert arrow, which is always named Use default (Jakub, 19 Dec), not as bringing back what was cleared.

The choices are saved with the project. Try again uses them, and Regenerate starts with them; until now Regenerate ignored them and always detected both. What is picked in Regenerate is saved once the new lines are.

## How it's made

- The languages come from the model: `SpeechToText::languages`, answered by the Whisper adapter from whisper.cpp's own list, reaches the UI as `SpeechPort.languages`. Another model brings its own list; nothing else changes.
- `find_again` and `project_regenerate_lines` take the choices, and project rows carry the saved ones (`find`).
- `Select` gets a search box (`search`) and buttons inside the field (`onClear`, `actions`), as `Field` has. The list keeps its size while it's narrowed, so it doesn't jump.
- `FindOptions` holds the two fields for both dialogs.

Tests: `tests/ui/language-and-people.test.tsx`, `tests/contract/core_speech.rs`, `client/adapters/whisper/src/lib.rs`.
