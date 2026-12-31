import { useEffect, useLayoutEffect, useRef, type HTMLAttributes, type RefObject } from "react";

/** Something that scrolls, with a fade at the side where there is more. `across`: from side to side, with the pressed
 *  button in the middle at first. `bar`: a scrollbar beside it, moved with it. */
export function Scroll({ across = false, className = "", children, bar, ...rest }: HTMLAttributes<HTMLDivElement> & { across?: boolean; bar?: RefObject<HTMLElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const look = useRef(() => {
    const el = box.current;
    if (!el) return;
    const [at, seen, all] = across ? [el.scrollLeft, el.clientWidth, el.scrollWidth] : [el.scrollTop, el.clientHeight, el.scrollHeight];
    const before = at > 1, after = at + seen < all - 1;
    // Not state: Record draws every frame, and only the fade changes.
    if (before || after) el.dataset.more = before && after ? "mid" : after ? "start" : "end";
    else delete el.dataset.more;
    if (!bar?.current) return;
    // 8 px off both ends of what is seen.
    const part = (seen - 16) / all;
    bar.current.hidden = !(before || after);
    bar.current.style.top = `${el.offsetTop + 8 + at * part}px`;
    bar.current.style.height = `${seen * part}px`;
  });
  useEffect(() => look.current());
  useLayoutEffect(() => {
    const el = box.current!;
    const on = across && el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
    if (typeof ResizeObserver === "undefined") return;
    const size = new ResizeObserver(() => look.current());
    size.observe(el);
    return () => size.disconnect();
  }, [across]);
  return <div ref={box} className={`${across ? "ph-across" : "ph-scroll"} ${className}`} onScroll={() => look.current()} {...rest}>{children}</div>;
}
