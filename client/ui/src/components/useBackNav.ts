import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Back between views (DUB-25): every view change is a history entry, so the window's
 * (or browser's) Back and Forward move between views without reloading the app.
 */
export function useBackNav<T extends string>(current: T, show: (view: T) => void): { canBack: boolean; back: () => void } {
  const depth = useRef(0);
  const [canBack, setCanBack] = useState(false);
  // The view a Back or Forward asked for: reaching it adds no entry.
  const popped = useRef<T | null>(null);
  const started = useRef(false);
  const showRef = useRef(show);
  showRef.current = show;

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      history.replaceState({ ...(history.state ?? {}), view: current, depth: 0 }, "");
      return;
    }
    if (popped.current === current) {
      popped.current = null;
      return;
    }
    popped.current = null;
    depth.current += 1;
    history.pushState({ view: current, depth: depth.current }, "");
    setCanBack(true);
  }, [current]);

  useEffect(() => {
    const on = (e: PopStateEvent) => {
      const s = e.state as { view?: T; depth?: number } | null;
      if (!s?.view) return;
      depth.current = s.depth ?? 0;
      setCanBack(depth.current > 0);
      popped.current = s.view;
      showRef.current(s.view);
    };
    addEventListener("popstate", on);
    return () => removeEventListener("popstate", on);
  }, []);

  return { canBack, back: useCallback(() => history.back(), []) };
}
