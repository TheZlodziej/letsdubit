# Plan: Update the desktop app from inside the app (DUB-37)

| Module | Change |
| --- | --- |
| scripts/updater.mjs | New. `endpoint(repo, branch)`, `releaseConfig({version, pubkey, repo, branch})`, `manifest({version, repo, branch, sigs, date, notes})`; CLI `config <out>` (env VERSION, PUBKEY, REPO, BRANCH) and `manifest <dir>` (reads `<dir>/*.sig`, writes `<dir>/latest.json`) |
| .github/workflows/desktop-release.yml | `VERSION: 0.1.${{ github.run_number }}`; build: write `tauri.release.json`, pass it to every build with the signing secrets, macOS `app,dmg`, matrix `updater_files` collected when the key is set, deb signed; release: checkout, `manifest dist`, drop `.sig`, notes name the version |
| client/desktop/src-tauri | `tauri-plugin-updater` dependency, `plugins.updater` (empty) in `tauri.conf.json`; `updates.rs`: `update_check` → `Option<UpdateOffer>`, `update_install(progress: Channel<u8>)` downloads, verifies, installs, restarts; pure `offer` and `percent` with unit tests; registered in `main.rs` |
| client/ui/src/ports | `UpdateOffer { version, current }`, `UpdatesPort { check(), install(progress) }`, `Platform.updates?` |
| client/ui/src/adapters/tauri | `updates` answered by the two commands (Channel for progress) |
| client/desktop/src-tauri (19 Dec) | `release_page` from the update address, `page` in `UpdateOffer`, `update_open_page` opens it with explorer / open / xdg-open |
| client/ui/src/components/UpdateDialog.tsx | New, from the sheet's dialog classes (`.overlay`, `.dialog`, `.btn`, `.btn pri`): offer, downloading, error |
| client/ui/src/App.tsx | Desktop app checks once after the profile exists; shows the dialog when no party, Record, editor or unsaved changes are on screen |
| README.md | "Updates": how they work, per platform, and setting up the key (generate, two secrets, one variable) |

Interfaces: `UpdatesPort` is new; the Tauri updater plugin is its only provider, behind two commands in the desktop root. No sheet change: the dialog reuses the existing dialog component's classes and tokens.

Deviations: earlier commits say DUB-35 and DUB-36, which the Join a party redesign and One Party screen took first; the key is DUB-37. Branch is `claude/project-thread-bgq4wn` (this session can only push there), not `feat/DUB-37-desktop-updates`. G1 and G2 are asked together in the pull request, since Jakub said go on 18 Dec.
