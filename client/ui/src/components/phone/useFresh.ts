import { useLayoutEffect, useRef, type MouseEvent } from "react";

/** How long a new screen or drawer takes no taps. */
export const FRESH_MS = 350;

/** Takes no taps for `ms` after it came up, or, for one that says `what` it is, after that changed: a second tap that comes
 *  too late was for what was there before (DUB-213). Goes on `onClickCapture`. */
export function useFresh(ms: number, what?: string): (e: MouseEvent) => void {
  const since = useRef(-Infinity);
  const was = useRef(what);
  useLayoutEffect(() => {
    if (what === undefined || what !== was.current) since.current = performance.now();
    was.current = what;
  }, [what]);
  return (e) => {
    // 0: a key or a screen reader pressed it.
    if (e.detail === 0 || performance.now() - since.current >= ms) return;
    e.stopPropagation();
    e.preventDefault();
  };
}
