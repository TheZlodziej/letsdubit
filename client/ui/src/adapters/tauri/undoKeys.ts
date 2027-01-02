/** Linux's web view has no keys for undo and redo in a field (DUB-217): Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y. */
export function undoKeys() {
  addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (!e.ctrlKey || e.altKey || e.metaKey || (key !== "z" && key !== "y")) return;
    const on = e.target as HTMLElement;
    if (!on.matches("textarea,input:not([type=checkbox],[type=range],[type=color])")) return;
    // Once all have heard it: one that has an undo of its own keeps it.
    setTimeout(() => { if (!e.defaultPrevented) document.execCommand(key === "y" || e.shiftKey ? "redo" : "undo"); });
  });
}
