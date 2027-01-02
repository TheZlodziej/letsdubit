// The platform's own shortcut keys: ⌘ on macOS, Ctrl elsewhere (DUB-53).

export const isMac = (): boolean => /Mac|iPhone|iPad|iPod/.test(globalThis.navigator?.platform || globalThis.navigator?.userAgent || "");

/** The shortcut modifier is held (Ctrl, or ⌘ on a Mac keyboard), without Alt. */
export const modKey = (e: { ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean => (e.ctrlKey || e.metaKey) && !e.altKey;

/** How the platform writes a shortcut: "⌘S" on macOS, "Ctrl+S" elsewhere. */
export const shortcut = (key: string, shift = false): string => (isMac() ? `⌘${shift ? "⇧" : ""}${key}` : `Ctrl+${shift ? "Shift+" : ""}${key}`);

/** The modifier alone, held while the wheel turns. */
export const modName = (): string => (isMac() ? "⌘" : "Ctrl");

/** The Enter key, which a Mac's keyboard calls Return. */
export const enterKey = (): string => (isMac() ? "Return" : "Enter");

/** Redo: ⌘⇧Z on macOS, Ctrl+Y elsewhere. */
export const redoKey = (): string => (isMac() ? shortcut("Z", true) : shortcut("Y"));

/** A question, a menu or an open list is on top: keys are for it, not for the screen behind (B13). */
export const isCovered = (): boolean => !!document.querySelector("[role=dialog],[role=alertdialog],[role=menu],[data-select]");

/** Something is being typed here, so single keys are letters. A box to tick, a slider or a colour isn't. */
export const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.matches("textarea, select, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=button])"));
