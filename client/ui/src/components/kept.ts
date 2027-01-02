import { useLayoutEffect, useRef, useState, type UIEvent } from "react";

/** A list's search and how far it's scrolled, kept until the app closes (DUB-217). */
export interface Kept { query: string; top: number }
export const nothingKept = (): Kept => ({ query: "", top: 0 });

/** `rows`: how many there are, null until they're read. */
export function useKept(kept: Kept | undefined, rows: number | null) {
  const [own] = useState(nothingKept);
  const to = kept ?? own;
  const [query, set] = useState(to.query);
  const box = useRef<HTMLDivElement>(null);
  const back = useRef(false);
  const read = rows !== null;
  useLayoutEffect(() => {
    if (!read) return;
    box.current!.scrollTop = to.top;
    back.current = true;
  }, [read, to]);
  const setQuery = (q: string) => { to.query = q; set(q); };
  // Nothing to search in: what was typed would hide the next one.
  if (rows === 0 && query) setQuery("");
  return { query, setQuery, scroll: { ref: box, onScroll: (e: UIEvent<HTMLDivElement>) => { if (back.current && e.target === e.currentTarget) to.top = e.currentTarget.scrollTop; } } };
}
