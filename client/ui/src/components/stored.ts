// What this computer or browser remembers of the screens. A browser can refuse it (cookies off, a page in another app):
// then it is forgotten, and everything else works (DUB-216).

export const stored = (key: string): string | null => {
  try { return localStorage.getItem(key); } catch { return null; }
};

/** null forgets it. */
export const store = (key: string, value: string | null): void => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* forgotten */ }
};
