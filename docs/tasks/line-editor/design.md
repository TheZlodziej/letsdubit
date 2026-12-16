# Design: Line editor

Asked by Jakub (2026-12-14): "Im not able to add characters or lines on my own", "There is no timeline". Canvas: Editor artboard (Line editor).

## What the host does

1. Edit on a project opens the editor (DUB-6 shell): Characters and Lines on the left, the video and the selected line on the right, the timeline along the bottom.
2. **Characters:** Add makes "Character N" with the next colour; the name is edited in place (Enter or Save); the swatch cycles the colour; Remove asks if the character has lines, and those lines become unassigned.
3. **Lines:** Add makes a 2-second line at the playhead for the selected character (or none). Selecting a line jumps the video to it. Remove deletes the selected line. Search filters by text.
4. **Selected line:** Character (dropdown), Text, In and Out with "Set to playhead" buttons and ±0.1 s nudges, Duration shown. Previous/next line buttons; Play line plays from In to Out.
5. **Timeline:** a ruler, one track per character plus an "Unassigned" track, a block per line in the character's colour, and the playhead. Clicking empty space seeks; clicking a block selects the line; dragging a block moves it, dragging its edges sets In or Out. Zoom slider. Space plays or pauses.
6. **Saving:** edits are a draft. The footer says "Not saved" with Discard and Save, as on the canvas; leaving with unsaved edits asks first. Save checks everything in core and writes `script.json` in the project folder.
7. Projects shows each project's Characters and Lines counts.

## Rules (core)

- Character name 1 to 40 characters, one line, unique (ignoring case). Colour `#RRGGBB`. At most 40 characters.
- Line: 0 ≤ In < Out ≤ video length, at least 0.2 s long, text up to 500 characters (may be empty), character exists or none. Lines are kept sorted by In. Lines may overlap (people talk over each other).

## Not in this task

Split and Merge (canvas toolbar), undo, waveform, detected lines (DUB-7 fills the same script), assigning players (DUB-9).

## Architecture

- Core `script.rs`: `Script { characters, lines }`, `check_script(script, length_ms)`, palette, `next_character`.
- `ProjectStore` gains `load_script` and `save_script`; the project-folder adapter keeps `script.json` (version 1) beside `letsdubit.json`. A missing file is an empty script.
- Desktop commands `project_script` and `project_script_save`; `ProjectDto` gains character and line counts.
- UI: `ScriptPort` methods on `ProjectsPort`; `features/editor/` with the draft reducer (pure, tested), panels and `Timeline`.
