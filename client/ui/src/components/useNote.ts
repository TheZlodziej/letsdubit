import { useCallback, useEffect, useRef, useState } from "react";

/** How long a status bar message stays: a note, then a problem (read longer). */
export const NOTE_MS = 4000;
export const PROBLEM_MS = 10000;

/**
 * A status bar message that goes away by itself after `ms`. Showing a new one
 * restarts the wait; "" clears it at once.
 */
export function useNote(): [string, (text: string, ms?: number) => void] {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((t: string, ms = NOTE_MS) => {
    clearTimeout(timer.current);
    setText(t);
    if (t) timer.current = setTimeout(() => setText(""), ms);
  }, []);
  return [text, show];
}
