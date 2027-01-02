// The drawers that are open, the top one last: a phone's Back closes that one first (DUB-216).

const open: (() => void)[] = [];

export function addDrawer(close: () => void): () => void {
  open.push(close);
  return () => { const i = open.lastIndexOf(close); if (i >= 0) open.splice(i, 1); };
}

/** Closes the top one; false when none is open. */
export function closeDrawer(): boolean {
  const top = open.at(-1);
  top?.();
  return !!top;
}
