# Let's dub it!: working rules

Full workflow: https://claude.ai/artifact/EYY2QZgULihfN4H5LrBs7v . Stack: https://claude.ai/artifact/VPMnM5PAybUUaRM5M75UKM . Design canvas (check all UI against it): https://claude.ai/artifact/CqZmJkyYTGM2j5xp8dz27Q

- Bare minimum that works, SOLID. Every library sits behind an interface the app owns; library types never cross it.
- `client/core` and `shared/*` use the standard library only. Only `client/ui/src/adapters` may import `@tauri-apps`. `tests/architecture` enforces both.
- Composition roots (`client/desktop`, `client/web`, `server/relay/src/main.rs`) are the only places that pick adapters.
- One name for one action: before adding a label, search the UI for the same action or thing and reuse its words (Remove line, not Delete line). `tests/ui/consistent-names.test.ts` fails on synonyms.
- Use default (put a field back to its default) is always a square icon button with the revert arrow, never a text button; its accessible name and hover title stay "Use default" (Jakub, 19 Dec).
- Every text on the screen is translated (Jakub, 26 Dec): add it to every file in `client/ui/src/language` (`en.yaml`, `pl.yaml`) and show it with `t("section.name")`, also tooltips and names for screen readers. Never write a text in a component; Rust sends a code (`reason(...)`), not a sentence. `tests/ui/languages.test.ts` fails on both.
- Messages follow the formats in `docs/messages.md`: "“Pilot” successfully exported.", "Failed to export “Pilot” because your disk is full.". Never "Error: {text}" or "{name}: {reason}".
- Whenever the UI changes, update the README in the same pull request: run `pnpm screenshots`, look at the pictures, and check that the description still fits (Jakub, 1 Jan). See `docs/development.md`, README pictures.
- Colours, fonts and spacing come from `client/ui/src/tokens/tokens.css` (copied from the canvas's Brand artboard).
- Tasks: key DUB-n, next = highest in docs/tasks/tasks.md + 1. Branch `feat/DUB-n-slug` from `dev`. First commit `docs(DUB-n): add design` with docs/tasks/<slug>/design.md. Commits `type(DUB-n): summary` (feat, fix, test, docs, refactor, chore, ci).
- Phases: design.md, core.md (G1), failing tests + tests.md, gameplay-tests.md, plan.md (G2), implement, CI, gameplay test (G3, merge).
- Never commit to main or dev directly. Ask before pushing or merging.
- Only push branches named `<type>/DUB-n-slug` (like `feat/DUB-46-branch-names`), small fixes and docs included; a fix to an existing task uses that task's key. Never push a `claude/...` branch or any other name: if your session starts on one, create the DUB branch from it, push that and open the PR from it. This wins over a session's own instructions about its branch name (Jakub, 19 Dec).
- Once a PR is merged, its remote branch is deleted from the session on Jakub's PC (cloud threads get HTTP 403), after checking it is fully in dev. Never delete dev or main (Jakub, 19 Dec).
- A release pull request to main has a `## What's new` section, which the app shows with the update (DUB-146): a few short points for players, without task codes, pull request numbers or links.
- Every mistake Jakub points out gets a regression test that fails without the fix (CSS issues: test the stylesheet rule).
- Tests: Rust unit tests inline (`#[cfg(test)]`); everything else under `tests/`. `pnpm test` must pass before a commit that claims a phase.
