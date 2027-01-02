/**
 * Keeps a drag's cursor wherever the pointer goes, until the button is let go (DUB-171). Call it on the press.
 * A right-click meanwhile opens no menu (B47).
 */
export function holdCursor(cursor: "move" | "grabbing" | "ew-resize" | "ns-resize" | "text") {
  const root = document.documentElement;
  root.style.setProperty("--drag-cursor", cursor);
  root.setAttribute("data-dragging", "");
  const end = (e?: Event) => {
    // The press takes the focus from what had it: only the window's own blur ends the drag.
    if (e?.type === "blur" && e.target instanceof Node) return;
    root.removeAttribute("data-dragging");
    root.style.removeProperty("--drag-cursor");
    for (const type of ENDS) removeEventListener(type, end, true);
    removeEventListener("pointermove", moved, true);
    removeEventListener("contextmenu", noMenu, true);
  };
  // On a Mac, Ctrl+click is the right-click itself and not a second button.
  const noMenu = (e: MouseEvent) => { if (!e.ctrlKey) { e.preventDefault(); e.stopPropagation(); } };
  // Let go outside the window, which may not hear of it.
  const moved = (e: PointerEvent) => { if (!(e.buttons & 1)) end(); };
  for (const type of ENDS) addEventListener(type, end, true);
  addEventListener("pointermove", moved, true);
  addEventListener("contextmenu", noMenu, true);
}

const ENDS = ["pointerup", "pointercancel", "blur"] as const;
