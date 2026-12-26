import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Dialog, type DialogTitle } from "./Dialog";
import { t } from "../language";

/**
 * Asks before something that can't be undone. Escape, Close or Cancel keeps things as they are; with `onCancel`,
 * both buttons do something, the main one is the one to press unless it loses something, and Escape or Close backs out
 * (Move your projects too?).
 * `delete` and `warn` lose something, so their main button is red. With `save`, a Save after it loses nothing.
 */
export function ConfirmDialog({ kind, title, children, extra, yes, no, onYes, onNo, onCancel, save, wide }: {
  kind: "ask" | "warn" | "delete"; title: DialogTitle; wide?: boolean; children: ReactNode; extra?: ReactNode; yes: string; no: string;
  onYes: () => void; onNo: () => void; onCancel?: () => void; save?: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  const main = !!onCancel && kind === "ask";
  useLayoutEffect(() => first.current?.focus(), []);
  return (
    <Dialog kind={kind} role="alertdialog" title={title} size={wide ? "wide" : undefined} onClose={onCancel ?? onNo} extra={extra}
      actions={<>
        <button ref={main ? undefined : first} type="button" className="btn" onClick={onNo}>{no}</button>
        <button ref={main ? first : undefined} type="button" className={kind === "ask" ? "btn pri" : "btn del"} onClick={onYes}>{yes}</button>
        {save && <button type="button" className="btn pri" onClick={save}>{t("common.save")}</button>}
      </>}>
      {children}
    </Dialog>
  );
}
