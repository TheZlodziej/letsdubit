# Gameplay tests: Project skeleton

### GP1 Desktop window matches the sheet
Covers: AC1, AC3. Run by: manual (screenshot compared with the Brand artboard).
Steps: `pnpm dev:desktop` with the OS in light mode, then in dark mode.
Pass if: wordmark and background match "On light" / "On dark" in the Brand artboard.

### GP2 Browser page matches the sheet
Covers: AC2, AC3. Run by: bot (Playwright screenshot in light and dark).
Steps: `pnpm dev:web`, open the page with prefers-color-scheme light, then dark.
Pass if: same as GP1.

### GP3 CI on three OSes
Covers: AC9. Run by: manual, once a remote exists.
Pass if: the workflow runs `pnpm test` on Windows, macOS and Linux and is green.
