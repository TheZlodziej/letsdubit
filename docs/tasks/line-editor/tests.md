# Tests: Line editor

| AC | Test |
| --- | --- |
| AC1 | tests/ui/line-editor.test.tsx "Im not able to add characters"; draft "adds characters with free names and colours" |
| AC2 | "removing a character with lines asks first" |
| AC3 | "…or lines on my own" |
| AC4 | "…or lines on my own" (text, character, typed In/Out, ↑ ↓, set to playhead, bad time); core script.rs "bad_scripts_say_what_is_wrong" |
| AC5 | "There is no timeline", "the timeline: click empty space seeks…" |
| AC6 | "Discard brings the saved script back…", contract core_project "a_script_is_checked_saved_and_marks_the_project_edited", project-folder "keeps_the_script_beside_the_project" |
| AC7 | "Projects shows each project's character and line counts after a save" |
| AC8 | tests/architecture (unchanged rules) |

Also: "Space plays and pauses; I and O…", stylesheet rules for timeline blocks and the editor layout.
