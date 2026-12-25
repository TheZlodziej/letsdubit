import { useEffect, useRef, type ReactNode } from "react";
import { Dialog, type DialogTitle } from "./Dialog";

/**
 * Asks before something that can't be undone. Escape, Close or Cancel keeps things as they are; with `onCancel`,
 * both buttons do something and Escape or Close backs out (Move your projects too?).
 * `delete` and `warn` lose something, so their main button is red.
 */
export function ConfirmDialog({ kind, title, children, extra, yes, no, onYes, onNo, onCancel, size }: {
  kind: "ask" | "warn" | "delete"; title: DialogTitle; /** Room for a list, or for a form. */ size?: "wide" | "large"; children?: ReactNode; extra?: ReactNode; yes: string; no: string;
  onYes: () => void; onNo: () => void; onCancel?: () => void;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);
  return (
    <Dialog kind={kind} role="alertdialog" title={title} size={size} onClose={onCancel ?? onNo} extra={extra}
      actions={<>
        <button ref={keep} type="button" className="btn" onClick={onNo}>{no}</button>
        <button type="button" className={kind === "ask" ? "btn pri" : "btn del"} onClick={onYes}>{yes}</button>
      </>}>
      {children}
    </Dialog>
  );
}
