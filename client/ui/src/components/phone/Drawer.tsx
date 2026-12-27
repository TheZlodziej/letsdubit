import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useEscape } from "../useEscape";
import { t } from "../../language";
import { Scroll } from "./Scroll";

/** Comes up from the bottom of a phone (DUB-197). A press beside it, its handle or Escape closes it. `top` stays while
 *  the rest scrolls. */
export function Drawer({ label, role = "dialog", closeName, top, className, onClose, children }: {
  label: string; role?: "dialog" | "alertdialog"; closeName?: string; top?: ReactNode; className?: string; onClose: () => void; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEscape(onClose);
  useLayoutEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus();
    // The screen behind takes the focus again only once it's drawn without `inert`.
    return () => { requestAnimationFrame(() => { if (from?.isConnected && document.activeElement === document.body) from.focus(); }); };
  }, []);
  return (
    <>
      <div className="ph-scrim" aria-hidden="true" onClick={onClose} />
      <div ref={box} className="ph-drawer" role={role} aria-modal="true" aria-label={label} tabIndex={-1}>
        <button type="button" className="ph-grab" aria-label={closeName ?? t("common.close")} onClick={onClose}><span /></button>
        {top}
        <Scroll className={className}>{children}</Scroll>
      </div>
    </>
  );
}
