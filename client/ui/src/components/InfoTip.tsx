import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { placeUnder } from "./onScreen";
import { t } from "../language";

/** An (i) that explains a setting: on hover, on a click and with the keyboard. */
export function InfoTip({ about, children }: { /** The setting's name. */ about: string; children: string }) {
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
      <button ref={button} type="button" className="fld-btn" aria-label={t("common.about", { what: about })} aria-describedby={open ? id : undefined}
        onPointerEnter={() => setOpen(true)} onPointerLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}>
        <Icon name="info" size={16} />
      </button>
      {open && <span ref={tip} id={id} role="tooltip" className="tip">{children}</span>}
    </>
  );
}
