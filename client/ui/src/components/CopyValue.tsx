import { useRef, type ReactNode } from "react";
import type { ClipboardPort } from "../ports";
import { CopyButton } from "./Field";
import { Icon, type IconName } from "./Icon";

/** A value you can only read, in a field with Copy; a click on the value copies it too (Jakub, 20 Dec 19:27). Without a clipboard there is no Copy. */
export function CopyValue({ label, copyLabel = label, text, clipboard, note, said, lead, children }: {
  label: string; copyLabel?: string; text: string; clipboard?: ClipboardPort; note: (text: string, problem?: boolean) => void; said?: string; lead?: IconName;
  /** More buttons, after Copy. */
  children?: ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <span className="fld fld-mask mono" role="group" aria-label={label}>
      {lead && <span className="fld-lead"><Icon name={lead} /></span>}
      <span className="fld-value cut" title={text} data-copies={!!clipboard || undefined} onClick={() => button.current?.click()}>{text}</span>
      {clipboard && <CopyButton ref={button} label={copyLabel} text={text} clipboard={clipboard} note={note} said={said} />}
      {children}
    </span>
  );
}
