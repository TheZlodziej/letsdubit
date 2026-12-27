import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { placeUnder } from "./onScreen";

/** A button that explains something: on hover, on a tap or click, and with the keyboard. */
export function Tip({ label, className, text, children }: { /** The button's name. */ label: string; className: string; text: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (open && tip.current && button.current) placeUnder(tip.current, button.current.getBoundingClientRect());
  }, [open]);
  // Scrolled or resized, the text would stay behind.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    addEventListener("scroll", close, true);
    addEventListener("resize", close);
    return () => { removeEventListener("scroll", close, true); removeEventListener("resize", close); };
  }, [open]);
  return (
    <>
      <button ref={button} type="button" className={className} aria-label={label} aria-describedby={open ? id : undefined}
        onPointerEnter={() => setOpen(true)} onPointerLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}>
        {children}
      </button>
      {open && <span ref={tip} id={id} role="tooltip" className="tip">{text}</span>}
    </>
  );
}
