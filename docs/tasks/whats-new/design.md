# DUB-146: what's new in an update

Jakub, 25 Dec: "add changelogs/custom message (from github description probably?) when the new version is released".

- **Update available** also shows what's new, under its text and while the update downloads. A long text scrolls there, so the buttons stay in view. Without a text the dialog is as before.
- Only there: nothing extra opens after the update, and there is no new button. Later keeps the update under the bell, and Update there opens the same dialog.

## Where the text comes from

1. The release job takes the **What's new** section of the pull request that was merged (`## What's new`, up to the next heading or line) and puts it at the top of the release's description, above the line and "Version …, built from …". Without that section there is no text: titles and commits are never used, as they hold task codes.
2. Jakub can write or change it in the release's description on GitHub (Edit on the release page). Everything above "Version …, built from …" is shown.
3. When there is a newer version, the app reads the description as it is then, so an edit shows up at the next start of the app, within about a minute. If GitHub doesn't answer in 3 seconds or refuses (60 questions an hour from one address), the text the release was made with, in `latest.json`, is shown instead.

The next release makes its own description, so a text is only for its version. A pull request's section can be changed until the release job runs, some minutes after CI.

## What it can hold

Paragraphs, lists, headings and bold. All of it becomes plain text on screen: links keep only their words, pictures and HTML are left out, and nothing in it can be clicked. The release page link is still made from the app's own update address.

## Pieces

- `scripts/updater.mjs whats-new`: the section of a pull request's description. `desktop-release.yml` puts it in the release and in `latest.json`.
- `letsdubit-http-download`: `text`, a small answer with a time limit.
- `client/desktop/src-tauri/src/updates.rs`: the description, or the text from `latest.json`; `UpdateOffer.news`.
- `WhatsNew` in `UpdateDialog`: shows it, through `newsBlocks.ts`.

Tests: `tests/ui/whats-new.test.tsx`, `tests/deploy/whats-new.test.ts`, and inline in `updates.rs` and `http-download`.
