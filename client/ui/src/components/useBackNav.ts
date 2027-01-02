import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Back between views (DUB-25): every view change is a history entry, so the window's
 * (or browser's) Back and Forward move between views without reloading the app.
 * They go past views that `skip` names: there is nothing to show there any more (DUB-160, DUB-162).
 * With `stay` true the view stays as it is (DUB-213).
 */
export function useBackNav<T extends string>(current: T, show: (view: T) => void, skip: (view: T) => boolean = () => false, stay: () => boolean = () => false): { canBack: boolean; back: () => void; previous: T | null; next: T | null; forward: () => void; forget: () => void } {
  const depth = useRef(0);
  // Each entry's view, by depth: Back's hover says where it goes (DUB-28).
  const views = useRef<T[]>([]);
  // The entries are in refs: this draws what they say now.
  const [, draw] = useState(0);
  const changed = useCallback(() => draw((n) => n + 1), []);
  // The view a Back or Forward asked for: reaching it adds no entry.
  const popped = useRef<T | null>(null);
  const started = useRef(false);
  // Views before this depth are forgotten (DUB-38).
  const first = useRef(0);
  const showRef = useRef(show);
  showRef.current = show;
  const skipRef = useRef(skip);
  skipRef.current = skip;
  const stayRef = useRef(stay);
  stayRef.current = stay;

  /** The entry Back (-1) or Forward (1) leads to. Past a skipped view can be the one that is open: that's no step either. */
  const near = useCallback((way: -1 | 1): number | null => {
    const passed = (v?: T) => v !== undefined && (skipRef.current(v) || v === views.current[depth.current]);
    let to = depth.current + way;
    while (to >= first.current && to < views.current.length && passed(views.current[to])) to += way;
    return to >= first.current && to < views.current.length ? to : null;
  }, []);
  const step = useCallback((way: -1 | 1) => { const to = near(way); if (to !== null) history.go(to - depth.current); }, [near]);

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
    // A new view drops where Forward went (Jakub, 17 Dec 02:08).
    views.current = [...views.current.slice(0, depth.current), current];
    changed();
  }, [current, changed]);

  useEffect(() => {
    const on = (e: PopStateEvent) => {
      const s = e.state as { view?: T; depth?: number } | null;
      if (!s?.view) return;
      const to = s.depth ?? 0;
      if (to !== depth.current && stayRef.current()) { history.go(depth.current - to); return; }
      // The window's history can't drop entries: landing on a forgotten one (a mouse's Back) returns to the first kept.
      if (to < first.current) { history.go(first.current - to); return; }
      // And landing on a skipped one goes on past it, or returns when there is nothing past it.
      if (to !== depth.current && skipRef.current(s.view)) { history.go((near(to < depth.current ? -1 : 1) ?? depth.current) - to); return; }
      // Back from there: the view never changed.
      if (to === depth.current && views.current[to] === s.view) return;
      depth.current = to;
      views.current[depth.current] = s.view;
      changed();
      popped.current = s.view;
      showRef.current(s.view);
    };
    addEventListener("popstate", on);
    return () => removeEventListener("popstate", on);
  }, [near, changed]);

  // A game is over: Back and Forward don't lead into it (Jakub, 18 Dec 12:52).
  const forget = useCallback(() => {
    first.current = depth.current;
    views.current = views.current.slice(0, depth.current + 1);
    changed();
  }, [changed]);

  const [before, after] = [near(-1), near(1)];
  return {
    forget, canBack: before !== null, back: useCallback(() => step(-1), [step]), forward: useCallback(() => step(1), [step]),
    previous: before === null ? null : views.current[before] ?? null, next: after === null ? null : views.current[after] ?? null,
  };
}
