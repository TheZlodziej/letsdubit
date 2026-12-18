# DUB-23: Rename DubParty to Let's dub it!

Jakub, 16 Dec 17:15: "Yes, rename everything to let's dub it".

## Names

| Was | Now |
|---|---|
| `dubparty-*` crates, `dubparty_*` modules | `letsdubit-*`, `letsdubit_*` |
| `@dubparty/*` packages | `@letsdubit/*` |
| `app.dubparty.desktop` (data folder, WebView2 folder) | `app.letsdubit.desktop` |
| `dubparty.json` in each project folder | `letsdubit.json` |
| `dubparty.*` browser storage keys | `letsdubit.*` |
| `DUBPARTY_*` environment variables | `LETSDUBIT_*` |
| Docker `dubparty-server`, `dubparty-relay`, `dubparty-web` | `letsdubit-server`, `letsdubit-relay`, `letsdubit-web` |
| Any "DubParty" text | "Let's dub it!" |

The Windows file description of the exe shows `Let\'s dub it!`; it should read `Let's dub it!`.

## Keeping what people already have

Nothing saved is lost:

- **Data folder.** On launch, if `app.letsdubit.desktop` doesn't exist but `app.dubparty.desktop` does, the app renames the old folder to the new name (the roaming one with the profile and projects, and the local one with WebView2's storage). A `projects-folder.txt` pointing inside the old folder is pointed at the new one. Skipped when `LETSDUBIT_DATA_DIR` is set, so test runs never touch real folders.
- **Projects.** A project folder with `dubparty.json` and no `letsdubit.json` is read, and the file renamed.
- **Browser storage.** On start, each `dubparty.*` key with no `letsdubit.*` twin is copied to the new key and the old one removed.

The old names stay only in the code that carries data over (and in this task's docs and the feedback log). An architecture test checks that.

## Not changed

- The relay's wire protocol has no app name in it.
- People hosting their own relay with an `.env` must rename `DUBPARTY_*` to `LETSDUBIT_*`; `docs/server-setup.md` says so.
