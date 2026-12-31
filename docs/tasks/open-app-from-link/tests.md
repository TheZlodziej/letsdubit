# DUB-201: Tests

- `tests/ui/open-app-from-link.test.tsx`: the link, written and read; which browsers open it by themselves; the page; the app
  filled in, in a party, hosting, and in the wizard.
- `tests/deploy/open-app-from-link.test.ts`: the installers register the scheme that the page opens.
- `client/desktop/src-tauri/src/party_links.rs`, `project_files.rs` (inline): links and files among the app's arguments.

Checked by eye on Linux: the app started with a link, and again with another while open; the page in Chromium without the app;
the `.deb`'s `x-scheme-handler/letsdubit`. The browser's own question, Windows and macOS need the gameplay test.
