import { useEffect, useRef } from "react";

interface Open { escape: (() => void) | null; blocks: boolean }
/** What is open and listens for Escape, the last one opened last. */
const all: { current: Open }[] = [];

/**
 * Escape closes a dialog, and only the top one (DUB-217). `onEscape` can change between draws; `null` = Escape does
 * nothing now, and goes on to the one under it unless this one `blocks` it.
 */
export function useEscape(onEscape: (() => void) | null, blocks = false) {
  const latest = useRef<Open>({ escape: onEscape, blocks });
  latest.current = { escape: onEscape, blocks };
  useEffect(() => {
    all.push(latest);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || all.filter((o) => o.current.escape || o.current.blocks).at(-1) !== latest) return;
      // One press closes one: the next one's listener comes after this.
      e.stopImmediatePropagation();
      latest.current.escape?.();
    };
    addEventListener("keydown", key);
    return () => { all.splice(all.indexOf(latest), 1); removeEventListener("keydown", key); };
  }, []);
}
