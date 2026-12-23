# DUB-91: The Mac's own window buttons

Jakub, 23 Dec: "native window controls in macos".

On a Mac the app drew its own Minimise, Maximise and Close on the right, like Windows. It now has the system's close, minimise and zoom buttons, top left. Windows, Linux and the browser stay as they are.

## The window

- `tauri.macos.conf.json` gives the Mac window `decorations`, an `Overlay` title bar and no system title: the app's own bar still fills the top, with the system's buttons over it. Tauri replaces the whole `windows` list for a platform, so the file repeats the title and sizes; a test keeps them equal to `tauri.conf.json`.
- The bar still drags the window, and a double-click on it still zooms.

## The app's bar

- `WindowPort.system` is there when the system draws the buttons. The top bar then draws none.
- The bar goes over the sidebar too, in one colour while the sidebar is collapsed. Over the expanded sidebar it has the sidebar's background and edge, so the two are one panel (Jakub, 23 Dec: "when its expanded make the top bar part of the drawer"). A line parts the bar from what is under it: under the whole bar while the sidebar is collapsed, and from the sidebar's edge on while it is expanded ("lets try a separation bar between the top app bar and the content when collapsed", then "when expanded make it start from the end of the drawer"). From the left: the system's buttons, the button that expands and collapses the sidebar, Back and Forward. On the right: the bell, then the logo and name, smaller. The sidebar starts under the bar with Play (Jakub, 23 Dec, after trying it: "make the collapse buttons and front/back buttons appear next to the traffic light buttons", "put the logo on top right after notifications icon (smaller)", "make the background the same as the rest of the bar").
- Record and the line editor have a line of their own on top. Under a bar that has one (a Mac's, the browser's) it goes, so there is one line, as wide as the others (Jakub, 23 Dec: "the spacer is wider then other lines").
- Setup, which has no sidebar, has the same bar without those three buttons.
- Elsewhere the sidebar keeps its logo and its button.

## Close still asks

The app's own Close asked before losing unsaved changes. The system's button and ⌘W don't go through it, so while there are unsaved changes the app holds the window's close and shows the same question (`WindowPort.system.holdClose`). At any other time the system closes the window by itself, so a stuck page can't keep it open. Leaving then uses `destroy`, which isn't held; only the Mac gets that permission (`capabilities/macos.json`).

Limits: in full screen the buttons hide and their place in the bar stays empty. Quitting with ⌘Q doesn't ask, as before.

Tests: `tests/ui/mac-window-controls.test.tsx`, `tests/deploy/mac-window.test.ts`.
