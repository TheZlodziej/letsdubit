# DUB-32: One name for one action

Jakub, 17 Dec 23:20: "the Delete line should be Remove line to stay consistent. Add consitency check to the workflow so this doesnt happen next time".

- The lines list's right-click menu says **Remove line** / **Remove selected**, like the timeline's menu and the "Remove 2 lines?" question.
- A test (`tests/ui/consistent-names.test.ts`) reads every menu label in `client/ui/src` and fails when the same thing is named with two verbs that mean the same (Delete / Remove).
- The workflow and CLAUDE.md gain a consistency check: before adding a label, search the UI for the same action and reuse its words.
