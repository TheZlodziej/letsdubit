# DUB-91: The Mac's own window buttons

Jakub, 23 Dec: "native window controls in macos".

On a Mac the app drew its own Minimise, Maximise and Close on the right, like Windows. It now has the system's close, minimise and zoom buttons, top left. Windows, Linux and the browser stay as they are.

## The window

- `tauri.macos.conf.json` gives the Mac window `decorations`, an `Overlay` title bar and no system title: the app's own bar still fills the top, with the system's buttons over it. Tauri replaces the whole `windows` list for a platform, so the file repeats the title and sizes; a test keeps them equal to `tauri.conf.json`.
- The bar still drags the window, and a double-click on it still zooms.

## The app's bar

- `WindowPort.system` is there when the system draws the buttons. The top bar then draws none, and the bell is at the right edge.
- The buttons have a strip of their own over the logo in the sidebar. The collapsed sidebar is 80 px wide instead of 64, so they stay inside it. The button that expands and collapses the sidebar is in the top bar, before Back and Forward (Jakub, 23 Dec: "the expand buttons should also be on the top next to navigation buttons on macos"); elsewhere it stays in the sidebar. In setup, which has no sidebar, the logo starts after them.

## Close still asks

The app's own Close asked before losing unsaved changes. The system's button and ⌘W don't go through it, so while there are unsaved changes the app holds the window's close and shows the same question (`WindowPort.system.holdClose`). At any other time the system closes the window by itself, so a stuck page can't keep it open. Leaving then uses `destroy`, which isn't held; only the Mac gets that permission (`capabilities/macos.json`).

Limits: in full screen the buttons hide and their strip stays empty. Quitting with ⌘Q doesn't ask, as before.

Tests: `tests/ui/mac-window-controls.test.tsx`, `tests/deploy/mac-window.test.ts`.
