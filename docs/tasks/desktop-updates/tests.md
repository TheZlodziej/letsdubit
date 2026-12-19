# Tests: Update the desktop app from inside the app (DUB-37)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | update address per branch; release config with the key (version, `createUpdaterArtifacts`, key, address) and without it (version only); `tauri.conf.json` has the updater with no address or key | tests/deploy/desktop-updates.test.ts |
| AC1 | workflow: `VERSION` `0.1.<run number>`; config written before building with `vars.TAURI_UPDATER_PUBKEY`; every build passes `--config src-tauri/tauri.release.json` and the signing secrets; macOS `--bundles app,dmg`; update files collected under fixed names only when the key is set; the deb signed with `tauri signer sign` | tests/deploy/desktop-updates.test.ts |
| AC2 | `latest.json`: five platform keys, URLs on the branch's release, signatures trimmed; platforms without a signature left out; nothing without any; made before the release is created, `.sig` files not uploaded | tests/deploy/desktop-updates.test.ts |
| AC3 | dialog names both versions, Update and restart is primary; no dialog with no update or a failed check; no check during the setup wizard | tests/ui/desktop-updates.test.tsx |
| AC4 | Later closes without installing; Update and restart installs, shows "Downloading… 42%" with buttons off; a failed install shows "Couldn't update: …" and Close | tests/ui/desktop-updates.test.tsx |
| AC5 | the dialog waits while hosting a party and opens after; it waits while Settings has unsaved changes | tests/ui/desktop-updates.test.tsx |
| AC6 | `offer`: an error or no update gives none, an update gives both versions; `percent`: whole percent, capped at 100, none when the size is unknown | client/desktop/src-tauri/src/updates.rs (inline, written with the module) |
| AC8 | the release page link in the offer and after a failure opens the page; no page, no link | tests/ui/desktop-updates.test.tsx |
| AC8 | `release_page`: `…/releases/download/<tag>/latest.json` → `…/releases/tag/<tag>`; anything but a GitHub release address gives none | client/desktop/src-tauri/src/updates.rs (inline) |
| AC7 | only `client/desktop/src-tauri/Cargo.toml` names `tauri-plugin-updater`; the UI has no updater package and calls `update_check` | tests/deploy/desktop-updates.test.ts; tests/architecture/ui-imports.test.ts (no `@tauri-apps` outside adapters) |

The existing DUB-34 test for the macOS build now expects `--bundles app,dmg`. Signing, `latest.json` on GitHub and the install itself only run on the runners and real machines (gameplay tests).
