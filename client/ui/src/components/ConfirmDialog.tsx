import { useEffect, useRef, type ReactNode } from "react";

/** Asks before something that can't be undone. Escape or Cancel keeps things as they are. */
export function ConfirmDialog({ title, children, yes, no, onYes, onNo }: {
  title: string; children: ReactNode; yes: string; no: string; onYes: () => void; onNo: () => void;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onNo(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onNo]);
  return (
    <div className="overlay">
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-h" aria-describedby="confirm-p" className="dialog">
        <h2 id="confirm-h" className="dialog-h">{title}</h2>
        <p id="confirm-p" className="dialog-p">{children}</p>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onYes}>{yes}</button>
          <button ref={keep} type="button" className="btn pri" onClick={onNo}>{no}</button>
        </div>
      </div>
    </div>
  );
}
