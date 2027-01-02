import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useEscape } from "../useEscape";
import { t } from "../../language";
import { Scroll } from "./Scroll";
import { addDrawer } from "./openDrawers";
import { useDragDown } from "./useDragDown";
import { FRESH_MS, useFresh } from "./useFresh";

/** Comes up from the bottom of a phone (DUB-197). A press beside it, its handle, a pull down, Escape or Back closes it. `top` stays while
 *  the rest scrolls. */
export function Drawer({ label, role = "dialog", closeName, top, className, onClose, children }: {
  label: string; role?: "dialog" | "alertdialog"; closeName?: string; top?: ReactNode; className?: string; onClose: () => void; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const fresh = useFresh(FRESH_MS);
  useEscape(onClose);
  useDragDown(box, onClose);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => addDrawer(() => close.current()), []);
  useLayoutEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    // It still is below the screen: scrolled to there, the whole page moved up and stayed so on an iPhone (Jakub, 27 Dec).
    box.current?.focus({ preventScroll: true });
    // The screen behind takes the focus again only once it's drawn without `inert`.
    return () => { requestAnimationFrame(() => { if (from?.isConnected && document.activeElement === document.body) from.focus({ preventScroll: true }); }); };
  }, []);
  return (
    <>
      <div className="ph-scrim" aria-hidden="true" onClickCapture={fresh} onClick={onClose} />
      <div ref={box} onClickCapture={fresh} className="ph-drawer" role={role} aria-modal="true" aria-label={label} tabIndex={-1}>
        <button type="button" className="ph-grab" aria-label={closeName ?? t("common.close")} onClick={onClose}><span /></button>
        {top}
        <Scroll className={className} bar={bar}>{children}</Scroll>
        <span ref={bar} className="ph-bar" aria-hidden="true" hidden />
      </div>
    </>
  );
}
