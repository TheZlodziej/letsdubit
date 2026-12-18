# Results: Project skeleton

Run 2026-12-13 on Windows 11 (host), Docker Desktop 27.2.

| Check | Covers | Result | Notes |
| --- | --- | --- | --- |
| `pnpm test` (Rust + UI) | AC3, AC6, AC7, AC8 | pass | 4 Rust, 41 UI tests |
| tests/e2e/web-compose | AC4 | pass | |
| tests/e2e/build-desktop | AC5, AC5b | pass | AppImage + .deb (bookworm), NSIS setup .exe (trixie, cross-built) |
| GP1 desktop window, light and dark | AC1, AC3 | pass | WebView2 via debug port: bg, text, bubble and bar colours equal the Brand artboard; Geist loaded |
| GP2 browser page, light and dark | AC2, AC3 | pass | Same values in Chromium |
| GP3 CI on three OSes | AC9 | not run | No remote yet |

Deviations from plan.md: Windows build uses a separate Debian 13 toolchain stage, because Debian 12's NSIS 3.08 lacks `Win\RestartManager.nsh`, which Tauri's installer script includes.
