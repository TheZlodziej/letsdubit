# Plan: Project skeleton

Summary: create the workspaces, an empty client core, the shared React UI with the sheet's tokens and the wordmark screen, the web and desktop composition roots, the web client image and compose file, the desktop build in Docker, and CI.

| Module / file | Change |
| --- | --- |
| Cargo.toml, package.json, pnpm-workspace.yaml | add client/core, client/desktop/src-tauri, client/ui, client/web, client/desktop |
| client/core | `letsdubit-core`, empty `ports` module, no dependencies |
| client/ui | tokens.css from the sheet, bundled Geist font, `StartScreen`, `App` |
| client/web | Vite entry for the browser; Dockerfile: build, then static files served by Caddy |
| client/desktop | Vite entry for the desktop; src-tauri: Tauri 2 shell, icons from the Brand artboard |
| deploy/web | compose.yaml, .env.example (`LETSDUBIT_WEB_PORT=8080`) |
| deploy/desktop-build | Dockerfile with Linux and Windows (cargo-xwin + NSIS) stages exporting only installers |
| tools/build-desktop.ps1, .sh | `-Linux` / `-Windows` (`--linux` / `--windows`), builds with `docker buildx --output`, so no container or image is left |
| .github/workflows/ci.yml | `pnpm test` on Windows, macOS, Linux |
| README.md, CLAUDE.md | run instructions, short workflow |

Interfaces: none yet. New dependencies: React, Vite, Tauri (composition roots only), Geist font, Caddy (web image only).
Commit order: 1. workspaces and core 2. UI 3. web root and image 4. desktop root 5. desktop build 6. CI and docs.
Risks: Windows cross-build is experimental in Tauri; fallback is building the Windows installer natively with `pnpm tauri build`.
Deviations: (filled in during phase 6)
