# DubParty

A party game where friends dub a video together: the host loads a video, DubParty finds the lines and characters, and each player records the characters they were given.

- Architecture: Rust core, Tauri 2 desktop app (host and players), browser client (players only), relay server in Docker.
- Workflow and task records: [docs/tasks/tasks.md](docs/tasks/tasks.md).

Branches: `main` is production, `dev` is development. Every task works on `feat/DUB-<n>-<slug>` from `dev`.
