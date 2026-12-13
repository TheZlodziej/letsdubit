# Core: Project skeleton

Core sentence: A developer can clone the repo and run the desktop app, the browser page and all tests with one command each, so that every later task starts from working code that already enforces the interface rule.

## Acceptance criteria

AC1 Given a clean checkout with the toolchain installed, when the developer runs the desktop dev command, then a desktop window opens showing the DubParty wordmark.
AC2 Given the same checkout, when the developer runs the web dev command, then a browser page shows the same wordmark from the same UI code.
AC3 Given the OS is in dark (or light) mode, when the start screen opens, then its background and wordmark use the design sheet's dark (or light) tokens.
AC4 Given a clean checkout, when the developer runs the test command, then all Rust and UI tests pass.
AC5 Given a third-party crate is added to the domain crate, when the tests run, then they fail with a message naming the domain crate and the rule.
AC6 Given UI code outside the adapters folder imports the desktop shell library, when the tests run, then they fail with a message naming the file and the rule.
AC7 Given the CI config, when it runs on Windows, macOS and Linux, then it runs the same test command on each (checked once a remote exists).

## In scope

Rust workspace with an empty domain crate, desktop shell, React UI with design tokens and the wordmark screen, browser entry point, the two dependency-rule checks, CI config, LF line endings, CLAUDE.md with the short workflow.

## Deferred to backlog

Relay, Docker and server guide (first M2 task). WebAssembly player core (first player task). Release builds and signing.

## Modules touched (rough)

Workspace root, crates/domain, ui, apps/desktop, apps/web, .github/workflows, docs.
