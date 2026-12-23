# DUB-96: Menus stay on screen

Jakub, 23 Dec: "sometimes select items are out of screen. also make sure if its too many items - you add a scrollbar", with a picture of the Character list on the dub screen cut off by the window's right edge.

## What happens

- Every drop-down opens under its field. Where that would pass the window's right edge, it ends at the field's right edge instead.
- With no room below, it opens above the field. A list longer than 320px scrolls, as before; with less room than it needs on both sides, it takes the side with more and scrolls there.
- Right-click and … menus, and their submenus, move in from every edge and scroll when taller than the window.
- A list that scrolls shows its scrollbar all the time, on a Mac too, and opens with the picked item in view.
- A name too long for the window ends in ….
- Making the window smaller moves an open list with it.

Before, a drop-down only looked at the window's bottom edge, and its scrollbar was hidden on a Mac until you scrolled. A menu guessed its size from the number of items and didn't scroll.

## Where

`components/onScreen.ts` measures and places all three: `placeUnder` (Select), `placeAt` (Menu), `placeBeside` (submenus, moved from `Menu.tsx`). CSS anchor positioning would do most of this, but Firefox and the older Macs' web view don't have it.

The Takes menu (DUB-93) places itself above its button and already scrolls; it gets the same scrollbar.

Tests: `tests/ui/menus-on-screen.test.tsx`.
