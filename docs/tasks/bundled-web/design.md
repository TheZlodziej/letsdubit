# DUB-44: Bundle the web app in the desktop installers (Jakub, 19 Dec)

Branched from `dev` (eacb2f6).

> Do them now then and I'll send you after you're done

Found while play-testing DUB-36: a party hosted on Local server from an installed app can't be joined in a browser. The local server serves the web app from `web/` in the app's resource folder (DUB-31, `local_server::web_dir`), but no installer puts it there. A development build falls back to `client/web/dist`, so it only works when running from the repository.

1. **Installers carry the web app.** Every desktop build made with the desktop `build` script or by Desktop release (Windows, macOS, Linux) builds the web app (WebAssembly player core, then the static files) and bundles `client/web/dist` as `web/` in the app's resources. The Web app switch on Local server then works on an installed app, and the browser link opens the Join page from the host's computer.
2. **Only release builds.** `tauri dev` and `cargo test` don't need the web app built: the bundling lives in its own config, `tauri.web.json`, which release builds add.
3. **No new UI.** Nothing changes in the app; the Web app switch and the browser link behave as on a development build.
