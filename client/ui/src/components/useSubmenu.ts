import { useEffect, useRef, useState, type PointerEvent } from "react";

interface Point { x: number; y: number }

/** How far a hand wavers: the triangle starts this much behind the mouse, and this much back isn't going back. */
const SLACK = 6;
/** A mouse that rests on another item this long means that one. */
const REST_MS = 250;

/** The side of `to` that faces `from`; null when `from` is above, under or in it. */
const nearSide = (from: Point, to: DOMRect) => (from.x <= to.left ? to.left : from.x >= to.right ? to.right : null);

/** Whether `at` is in the triangle between `from` and the two near corners of `to`. */
export function onTheWay(from: Point, at: Point, to: DOMRect) {
  const side = nearSide(from, to);
  if (side === null) return false;
  const start = from.x + (side > from.x ? -SLACK : SLACK);
  const part = (at.x - start) / (side - start);
  return part >= 0 && part <= 1 && at.y >= from.y + (to.top - from.y) * part && at.y <= from.y + (to.bottom - from.y) * part;
}

/**
 * Which item's submenu is open, by the mouse. It stays open while the mouse crosses other items on its way to it
 * (Jakub, 25 Dec: "you can use triangle/trapezoid method for that menus (all of them)"); anywhere else the item under
 * the mouse takes over at once.
 */
export function useSubmenu() {
  const [open, setNow] = useState<string | null>(null);
  // On the way: the items it crosses don't light up.
  const [crossing, setCrossing] = useState(false);
  /** Where the mouse left the open item, and the nearest it has been to the submenu since. */
  const way = useRef<{ from: Point; nearest: number } | null>(null);
  const rest = useRef(0);
  useEffect(() => () => clearTimeout(rest.current), []);

  const stay = () => { clearTimeout(rest.current); setCrossing(false); };
  const setOpen = (label: string | null) => { stay(); way.current = null; setNow(label); };

  /** The mouse is on an item: `label` names its submenu, null when it has none. */
  const over = (label: string | null, e: PointerEvent<HTMLElement>, entered: boolean) => {
    const at = { x: e.clientX, y: e.clientY };
    const submenu = e.currentTarget.parentElement!.querySelector(":scope > div > .submenu");
    if (label !== null && label === open) {
      stay();
      way.current = submenu?.contains(e.target as Node) ? null : { from: at, nearest: Infinity };
      return;
    }
    const w = way.current;
    if (submenu && w) {
      const box = submenu.getBoundingClientRect();
      const left = Math.abs((nearSide(w.from, box) ?? at.x) - at.x);
      if (onTheWay(w.from, at, box) && left <= w.nearest + SLACK) {
        w.nearest = Math.min(w.nearest, left);
        setCrossing(true);
        clearTimeout(rest.current);
        rest.current = window.setTimeout(() => setOpen(label), REST_MS);
        return;
      }
    }
    if (!entered && !w) return;
    setOpen(label);
    if (label !== null) way.current = { from: at, nearest: Infinity };
  };
  return { open, setOpen, crossing, stay, over };
}
