import { useEffect, useRef } from "react";

/** Escape closes a dialog. `onEscape` can change between draws; `null` = Escape does nothing now. */
export function useEscape(onEscape: (() => void) | null) {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") latest.current?.(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
}
