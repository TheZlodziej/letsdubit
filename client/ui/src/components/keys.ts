// The platform's own shortcut keys: ⌘ on macOS, Ctrl elsewhere (DUB-53).

export const isMac = (): boolean => /Mac|iPhone|iPad|iPod/.test(globalThis.navigator?.platform || globalThis.navigator?.userAgent || "");

/** The shortcut modifier is held (Ctrl, or ⌘ on a Mac keyboard), without Alt. */
export const modKey = (e: { ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean => (e.ctrlKey || e.metaKey) && !e.altKey;

/** How the platform writes a shortcut: "⌘S" on macOS, "Ctrl+S" elsewhere. */
export const shortcut = (key: string, shift = false): string => (isMac() ? `⌘${shift ? "⇧" : ""}${key}` : `Ctrl+${shift ? "Shift+" : ""}${key}`);

/** Redo: ⌘⇧Z on macOS, Ctrl+Y elsewhere. */
export const redoKey = (): string => (isMac() ? shortcut("Z", true) : shortcut("Y"));
