import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "./Icon";

export interface SelectOption {
  value: string;
  label: string;
  /** A square in this colour before the name (a character); "transparent" draws an empty one. */
  swatch?: string;
  disabled?: boolean;
}

/**
 * The app's own drop-down, used in place of the browser's so every one looks the same and can show
 * colour squares (Jakub, 17 Dec 03:52). Click or ↓ opens it on the picked option; ↑ ↓ move, Enter or a
 * click picks, Escape or a press elsewhere closes it.
 */
export function Select({ id, label, value, options, onChange, disabled, placeholder, className, style }: {
  id?: string;
  /** Its name, when no <label> points at it. */
  label?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Shown when no option has the value. */
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // The list's name: the field's own, or its <label>'s.
  const [name, setName] = useState<string | undefined>(label);
  const [at, setAt] = useState<{ left: number; top: number; width: number } | null>(null);
  const current = options.find((o) => o.value === value);

  const show = () => {
    if (disabled) return;
    const r = field.current?.getBoundingClientRect();
    setAt(r ? { left: r.left, top: r.bottom + 4, width: r.width } : null);
    setName(label ?? field.current?.labels?.[0]?.textContent ?? undefined);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) field.current?.focus();
  };

  // Focus the picked option (or the first) when it opens; stay inside the window.
  useLayoutEffect(() => {
    if (!open || !list.current) return;
    const el = list.current;
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight - 4 && at) {
      const above = (field.current?.getBoundingClientRect().top ?? 0) - 4 - r.height;
      el.style.top = `${Math.max(4, above)}px`;
    }
    const opts = [...el.querySelectorAll<HTMLButtonElement>("[role=option]:not(:disabled)")];
    (opts.find((o) => o.dataset.value === value) ?? opts[0])?.focus();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!list.current?.contains(e.target as Node) && !field.current?.contains(e.target as Node)) close(false);
    };
    const gone = () => close(false);
    addEventListener("pointerdown", away, true);
    addEventListener("blur", gone);
    return () => { removeEventListener("pointerdown", away, true); removeEventListener("blur", gone); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); }
      return close(e.key === "Escape");
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    e.stopPropagation();
    const opts = [...(list.current?.querySelectorAll<HTMLButtonElement>("[role=option]:not(:disabled)") ?? [])];
    const i = opts.indexOf(document.activeElement as HTMLButtonElement);
    opts[Math.max(0, Math.min(opts.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  };

  return (
    <>
      <button ref={field} type="button" id={id} role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open}
        value={value} disabled={disabled} className={`fld sel${className ? ` ${className}` : ""}`} style={style}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); e.stopPropagation(); show(); } }}>
        {current?.swatch && <Swatch colour={current.swatch} />}
        <span className="sel-name" data-placeholder={!current || undefined}>{current?.label ?? placeholder ?? ""}</span>
        <Icon name="down" />
      </button>
      {open && (
        <div ref={list} role="listbox" aria-label={name} data-select className="menu sel-list" onKeyDown={keys}
          style={at ? { left: at.left, top: at.top, minWidth: at.width } : undefined}>
          {options.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} data-value={o.value} disabled={o.disabled} className="mi"
              onClick={() => { close(); if (o.value !== value) onChange(o.value); }}>
              {o.swatch && <Swatch colour={o.swatch} />}<span className="cut">{o.label}</span>
              {o.value === value && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Swatch({ colour }: { colour: string }) {
  return <span aria-hidden="true" className="menu-swatch" data-none={colour === "transparent" || undefined} style={{ background: colour }} />;
}
