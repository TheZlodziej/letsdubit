import { useEffect, useRef, type ReactNode } from "react";
import { useEscape } from "./useEscape";

/**
 * Asks before something that can't be undone. Escape or Cancel keeps things as they are; with `onCancel`,
 * both buttons do something and Escape alone backs out (Start over or Continue, DUB-29).
 */
export function ConfirmDialog({ title, children, yes, no, onYes, onNo, onCancel, wide }: {
  title: string; wide?: boolean; children: ReactNode; yes: string; no: string; onYes: () => void; onNo: () => void; onCancel?: () => void;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);
  useEscape(onCancel ?? onNo);
  return (
    <div className="overlay">
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-h" aria-describedby="confirm-p" className={wide ? "dialog dialog-wide" : "dialog"}>
        <h2 id="confirm-h" className="dialog-h">{title}</h2>
        <div id="confirm-p" className="dialog-p">{children}</div>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onYes}>{yes}</button>
          <button ref={keep} type="button" className="btn pri" onClick={onNo}>{no}</button>
        </div>
      </div>
    </div>
  );
}
