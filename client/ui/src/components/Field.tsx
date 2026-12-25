import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { Icon, type IconName } from "./Icon";
import type { ClipboardPort } from "../ports";

/** A button inside a field, at its right end: an icon, or a word on grey (Paste, Change). */
export function FieldButton({ icon, label, text, title, onClick, disabled, done }: {
  icon?: IconName; label: string; text?: string; /** On hover, when it says more than the label. */ title?: string; onClick: () => void; disabled?: boolean; done?: boolean;
}) {
  return (
    <button type="button" className="fld-btn" aria-label={label} title={title ?? (text ? undefined : label)} data-text={text ? true : undefined} data-done={done || undefined}
      disabled={disabled} onClick={onClick}>
      {icon && <Icon name={icon} />}{text}
    </button>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  /** An icon before the text. */
  lead?: IconName;
  mono?: boolean;
  /** Clear, while there is something to clear. */
  onClear?: () => void;
  /** Buttons before the text. */
  start?: ReactNode;
  /** More buttons, after Clear. */
  actions?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
}

/** An input with its buttons inside (Jakub, 22 Dec: "I'd like the inputs to have the copy, clear (etc.) buttons integrated"). */
export function Field({ lead, mono, start, onClear, actions, inputRef, className, style, ...input }: FieldProps) {
  const own = useRef<HTMLInputElement | null>(null);
  return (
    <span className={`fld fld-mask${mono ? " mono" : ""}${className ? ` ${className}` : ""}`} style={style} data-disabled={input.disabled || undefined}
      // A press on the edge or the icon goes to the input too.
      onMouseDown={(e) => { if (!(e.target as Element).closest("input,button,.menu")) { e.preventDefault(); own.current?.focus(); } }}>
      {lead && <span className="fld-lead"><Icon name={lead} /></span>}
      {start}
      <input {...input} ref={(el) => { own.current = el; if (typeof inputRef === "function") inputRef(el); else if (inputRef) inputRef.current = el; }} />
      {onClear && !!input.value && !input.disabled && <FieldButton icon="close" label="Clear" onClick={() => { onClear(); own.current?.focus(); }} />}
      {actions}
    </span>
  );
}

/** − or + in a number field (Jakub, 25 Dec). `to` is the number it makes, undefined at the end of the range. */
export function StepButton({ up, name, to, onChange }: { up?: boolean; /** The field's name. */ name: string; to: number | undefined; onChange: (n: number) => void }) {
  return <FieldButton icon={up ? "plus" : "minus"} label={`${up ? "Increase" : "Decrease"} ${name}`} disabled={to === undefined} onClick={() => to !== undefined && onChange(to)} />;
}

/** Every search box: the lens, the text and Clear. */
export function SearchField({ label, value, onChange, width = 280, disabled }: { disabled?: boolean; label: string; value: string; onChange: (v: string) => void; width?: number | string }) {
  return (
    <Field type="search" lead="search" className="search" aria-label={label} placeholder="Search" disabled={disabled} value={value} style={{ width }}
      onChange={(e) => onChange(e.target.value)} onClear={() => onChange("")} />
  );
}

/** How long Copy shows its tick. */
const COPIED_MS = 1500;

/** Copies `text`, shows a tick for a moment and says so through `note`. */
export function CopyButton({ ref, label, text, clipboard, note, said, disabled, className }: {
  ref?: Ref<HTMLButtonElement>;
  /** What is copied: "Computer ID" makes "Copy Computer ID" and "Computer ID copied". */
  label: string; text: string; clipboard: ClipboardPort; note?: (text: string, problem?: boolean) => void; said?: string; disabled?: boolean; className?: string;
}) {
  const [copied, setCopied] = useState(0);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(0), COPIED_MS);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    try {
      await clipboard.write(text);
      setCopied((n) => n + 1);
      note?.(said ?? `${label} copied`);
    } catch {
      note?.("Couldn't copy. Select it and copy it yourself.", true);
    }
  };
  return (
    <button ref={ref} type="button" className={className ?? "fld-btn"} aria-label={`Copy ${label}`} title={`Copy ${label}`} data-done={copied > 0 || undefined} disabled={disabled} onClick={() => void copy()}>
      <Icon name={copied ? "check" : "copy"} />
    </button>
  );
}
