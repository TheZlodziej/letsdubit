import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Back between views (DUB-25): every view change is a history entry, so the window's
 * (or browser's) Back and Forward move between views without reloading the app.
 */
export function useBackNav<T extends string>(current: T, show: (view: T) => void): { canBack: boolean; back: () => void; previous: T | null; next: T | null; forward: () => void } {
  const depth = useRef(0);
  const [canBack, setCanBack] = useState(false);
  // Each entry's view, by depth: Back's hover says where it goes (DUB-28).
  const views = useRef<T[]>([]);
  const [previous, setPrevious] = useState<T | null>(null);
  // Where Forward goes (Jakub, 17 Dec 02:08); a new view drops it.
  const [next, setNext] = useState<T | null>(null);
  // The view a Back or Forward asked for: reaching it adds no entry.
  const popped = useRef<T | null>(null);
  const started = useRef(false);
  const showRef = useRef(show);
  showRef.current = show;

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      history.replaceState({ ...(history.state ?? {}), view: current, depth: 0 }, "");
      views.current = [current];
      return;
    }
    if (popped.current === current) {
      popped.current = null;
      return;
    }
    popped.current = null;
    // StrictMode runs this twice for the same view: one entry only.
    if (views.current[depth.current] === current) return;
    depth.current += 1;
    history.pushState({ view: current, depth: depth.current }, "");
    views.current = [...views.current.slice(0, depth.current), current];
    setPrevious(views.current[depth.current - 1] ?? null);
    setNext(null);
    setCanBack(true);
  }, [current]);

  useEffect(() => {
    const on = (e: PopStateEvent) => {
      const s = e.state as { view?: T; depth?: number } | null;
      if (!s?.view) return;
      depth.current = s.depth ?? 0;
      views.current[depth.current] = s.view;
      setPrevious(depth.current > 0 ? views.current[depth.current - 1] ?? null : null);
      setNext(views.current[depth.current + 1] ?? null);
      setCanBack(depth.current > 0);
      popped.current = s.view;
      showRef.current(s.view);
    };
    addEventListener("popstate", on);
    return () => removeEventListener("popstate", on);
  }, []);

  return { canBack, back: useCallback(() => history.back(), []), previous, next, forward: useCallback(() => history.forward(), []) };
}
