# Core: Project skeleton

Core sentence: A developer can clone the repo and run the desktop app, the browser page and all tests with one command each, so that every later task starts from working code that already enforces the interface rule.

## Acceptance criteria

AC1 Given a clean checkout with the toolchain installed, when the developer runs the desktop dev command, then a desktop window opens showing the Let's dub it! wordmark.
AC2 Given the same checkout, when the developer runs the web dev command, then a browser page shows the same wordmark from the same UI code.
AC3 Given the OS is in dark (or light) mode, when the start screen opens, then its background and wordmark use the design sheet's dark (or light) tokens.
AC4 Given only Docker is installed, when the developer runs the web client's compose command, then the wordmark page is served on the port set in its .env file (8080 by default).
AC5 Given only Docker is installed on Windows or Linux, when the developer runs the desktop build script with -Linux, -Windows or both (no flag means both), then the app is built inside Docker and only the requested installers appear in dist/desktop/<os>/: AppImage and .deb for Linux, NSIS .exe for Windows.
AC5b Given a build has finished or failed, when the developer looks at the repo and Docker, then no build container, intermediate image or temporary file is left behind, and dist/desktop/<os>/ holds only that run's installers.
AC6 Given a clean checkout, when the developer runs the test command, then all Rust and UI tests pass.
AC7 Given a third-party crate is added to the client core or a shared library, when the tests run, then they fail with a message naming the crate and the rule.
AC8 Given UI code outside the UI adapters folder imports the desktop shell library, when the tests run, then they fail with a message naming the file and the rule.
AC9 Given the CI config, when it runs on Windows, macOS and Linux, then it runs the same test command on each (checked once a remote exists).

## In scope

Rust and pnpm workspaces, an empty client core, desktop shell, React UI with design tokens and the wordmark screen, browser entry point, web client Docker image and its compose file, desktop build in Docker with a script for each host OS (PowerShell on Windows, bash on Linux) taking -Linux / -Windows flags, the two dependency-rule checks, CI config, LF line endings, README run instructions, CLAUDE.md with the short workflow.

## Deferred to backlog

Relay, its compose file, Caddy/HTTPS and the server setup guide (DUB-2). WebAssembly player core (first player task). macOS build (needs a Mac or a macOS CI runner; Docker cannot build it). MSI installer (WiX runs only on Windows). Signing, release builds.

## Modules touched (rough)

Workspace root, client/core, client/ui, client/desktop, client/web, deploy/web, tools, .github/workflows, docs.
