import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** What had the focus when a dialog or a menu opened, by its box. */
const openers = new WeakMap<Element, Element | null>();

/** Keeps what opened a dialog or a menu, so a dialog opened from it finds the way back. */
export const openedFrom = (box: Element, opener: Element | null) => void openers.set(box, opener);

/** `opener`, or what opened the closed menu or dialog it was in (the ⋯ button of the menu whose Rename was picked). */
function stillThere(opener: Element | null): HTMLElement | null {
  let at = opener;
  while (at && !at.isConnected) {
    let box: Element | null = at;
    while (box && !openers.has(box)) box = box.parentElement;
    at = box && openers.get(box)!;
  }
  return at instanceof HTMLElement && at !== document.body ? at : null;
}

const CAN_FOCUS = "a[href],button,input,select,textarea,video,[tabindex]";

/** What Tab stops at in a dialog. */
const stops = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>(CAN_FOCUS)]
  .filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert]") && (el.checkVisibility?.() ?? true));

/** The dialogs that are open, the top one last. */
const open: HTMLElement[] = [];

/**
 * A dialog over everything: Tab stays inside, and the focus goes back to what opened it when it closes (DUB-217).
 * `over` false: it covers one page only, and the rest of the app stays in reach. Its box needs tabIndex -1.
 */
export function useModal(ref: RefObject<HTMLElement | null>, over = true) {
  // Read while it's drawn: before its own field takes the focus, and before the menu it was picked in is gone.
  const [opener] = useState(() => document.activeElement);
  const byTab = useRef<"first" | "last" | null>(null);
  useLayoutEffect(() => {
    const box = ref.current!;
    openedFrom(box, opener);
    if (!over) return;
    open.push(box);
    // A dialog without a field of its own: the button behind it doesn't keep the focus.
    if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });
    const top = () => open[open.length - 1] === box;
    const go = (to: "first" | "last") => (stops(box).at(to === "first" ? 0 : -1) ?? box).focus();
    const key = (e: KeyboardEvent) => {
      byTab.current = null;
      if (e.key !== "Tab" || e.defaultPrevented || !top()) return;
      const all = stops(box), on = document.activeElement;
      const end = e.shiftKey ? all[0] : all.at(-1);
      if (on && box.contains(on) && on !== end && !(e.shiftKey && on === box)) {
        // The browser takes the step. Should it lead out, the focus is fetched back.
        byTab.current = e.shiftKey ? "last" : "first";
        return;
      }
      e.preventDefault();
      go(e.shiftKey ? "last" : "first");
    };
    const moved = (e: FocusEvent) => { const to = byTab.current; byTab.current = null; if (to && top() && !box.contains(e.target as Node)) go(to); };
    addEventListener("keydown", key);
    document.addEventListener("focusin", moved);
    return () => {
      open.splice(open.indexOf(box), 1);
      removeEventListener("keydown", key);
      document.removeEventListener("focusin", moved);
    };
  }, [ref, over, opener]);
  useLayoutEffect(() => {
    const box = ref.current!;
    return () => {
      const on = document.activeElement;
      if (!on || on === document.body || box.contains(on)) stillThere(opener)?.focus({ preventScroll: true });
    };
  }, [ref, opener]);
}
