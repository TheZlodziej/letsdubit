import { useEffect, useRef, type RefObject } from "react";

/** Let go this far down, or this fast (px a ms), it closes. */
const FAR_PX = 100;
const FAST = 0.5;
/** A finger that moved less than this is a press. */
const PRESS_PX = 6;
/** How long it takes to go down or back up, as in phone.css. */
const SLIDE_MS = 200;

/** Pulls a drawer down with the finger, by its handle or by its content when that is at its top (Jakub, 27 Dec: "Drawer is
 *  not draggable (the page refreshes when I try to)"). A list that is scrolled scrolls; sliders keep their own drag. */
export function useDragDown(box: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = box.current!;
    let from: { x: number; y: number; scroll: HTMLElement | null } | null = null;
    let pulled: number | null = null;
    let last = { y: 0, at: 0, speed: 0 };
    let leaving: ReturnType<typeof setTimeout> | undefined;

    const down = (e: TouchEvent) => {
      if (leaving || e.touches.length > 1) { if (!leaving) back(); return; }
      const on = e.target as HTMLElement;
      const { clientX: x, clientY: y } = e.touches[0];
      from = on.closest("input,textarea") ? null : { x, y, scroll: on.closest<HTMLElement>(".ph-scroll") };
      last = { y, at: e.timeStamp, speed: 0 };
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const { clientX: x, clientY: y } = e.touches[0];
      const dy = y - from.y;
      if (pulled === null) {
        if (Math.max(Math.abs(dy), Math.abs(x - from.x)) < PRESS_PX) return;
        // Up, sideways or in a list that isn't at its top: that scrolls.
        if (dy <= Math.abs(x - from.x) || (from.scroll?.scrollTop ?? 0) > 0) { from = null; return; }
        el.dataset.pulled = "";
      }
      // Else the browser refreshes the page.
      if (e.cancelable) e.preventDefault();
      pulled = Math.max(0, dy);
      el.style.translate = `0 ${pulled}px`;
      if (e.timeStamp > last.at) last = { y, at: e.timeStamp, speed: (y - last.y) / (e.timeStamp - last.at) };
    };
    const back = () => {
      from = null;
      if (pulled === null) return;
      pulled = null;
      delete el.dataset.pulled;
      el.style.translate = "";
    };
    const up = (e: TouchEvent) => {
      // A finger that stopped before it let go isn't fast.
      const fast = last.speed > FAST && e.timeStamp - last.at < 100;
      if (pulled === null || (pulled < FAR_PX && !fast)) return back();
      from = pulled = null;
      delete el.dataset.pulled;
      el.style.translate = "0 100%";
      leaving = setTimeout(() => close.current(), SLIDE_MS);
    };
    el.addEventListener("touchstart", down, { passive: true });
    // Not passive: React's own can't stop the browser's pull.
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", back);
    return () => {
      clearTimeout(leaving);
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", back);
    };
  }, [box]);
}
