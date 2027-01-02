import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FieldButton, SearchField } from "./Field";
import { Icon } from "./Icon";
import { placeUnder } from "./onScreen";
import { found } from "./search";
import { t } from "../language";

export interface SelectOption {
  value: string;
  label: string;
  /** A square in this colour before the name (a character); "transparent" draws an empty one. */
  swatch?: string;
  disabled?: boolean;
  /** A word that marks it, at the end of its row: why it's off. */
  mark?: string;
}

/**
 * The app's own drop-down, used in place of the browser's so every one looks the same and can show
 * colour squares (Jakub, 17 Dec 03:52). Click or ↓ opens it on the picked option; ↑ ↓ move, Enter or a
 * click picks, Escape or a press elsewhere closes it. A long list has a search box on top (DUB-135): typing narrows
 * the list and Enter picks the first one left.
 */
export function Select({ id, label, value, options, onChange, disabled, placeholder, none, className, style, search, arrow, onClear, actions }: {
  id?: string;
  /** Its name, when no <label> points at it. */
  label?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Shown when no option has the value. */
  placeholder?: string;
  /** What the open list says while there is nothing to pick. */
  none?: string;
  className?: string;
  style?: CSSProperties;
  /** Gives the list a search box with this name. */
  search?: string;
  /** Only the arrow, at the end of a field that is typed in too. */
  arrow?: boolean;
  /** Clear, inside the field, while there is something to clear. */
  onClear?: () => void;
  /** More buttons inside the field, after Clear. */
  actions?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // The list's name: the field's own, or its <label>'s.
  const [name, setName] = useState<string | undefined>(label);
  const [query, setQuery] = useState("");
  const shown = options.filter((o) => found(query, o.label));
  const inside = !!(onClear || actions);
  const current = options.find((o) => o.value === value);

  const show = () => {
    if (disabled) return;
    setName(label ?? field.current?.labels?.[0]?.textContent ?? undefined);
    setQuery("");
    setOpen(true);
  };
  const pick = (o: SelectOption) => { close(); if (o.value !== value) onChange(o.value); };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) field.current?.focus();
  };

  // Focus the search box, or the picked option (or the first), when it opens; stay inside the window, also when that gets smaller.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    const place = () => {
      const r = (field.current?.closest(".fld-mask") ?? field.current)?.getBoundingClientRect();
      if (!r) return;
      el.style.minWidth = `${r.width}px`;
      el.style.minHeight = "";
      placeUnder(el, r);
      // Narrowed by a search, the list keeps its size and place.
      if (search) {
        const { width, height } = el.getBoundingClientRect();
        el.style.minWidth = `${width}px`;
        el.style.minHeight = `${height}px`;
      }
    };
    place();
    const opts = [...el.querySelectorAll<HTMLButtonElement>("[role=option]:not(:disabled)")];
    const now = opts.find((o) => o.dataset.value === value) ?? opts[0];
    if (search) {
      el.querySelector("input")?.focus({ preventScroll: true });
      // The picked option in the middle: the search box covers the top.
      if (now) el.scrollTop = now.offsetTop - (el.clientHeight - now.offsetHeight) / 2;
    } else now?.focus();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [open, options.length]); // eslint-disable-line react-hooks/exhaustive-deps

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
      // Tab goes on from the field.
      return close();
    }
    if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      const first = shown.find((o) => !o.disabled);
      if (first && query.trim()) pick(first);
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    e.stopPropagation();
    const opts = [...(list.current?.querySelectorAll<HTMLButtonElement>("[role=option]:not(:disabled)") ?? [])];
    const i = opts.indexOf(document.activeElement as HTMLButtonElement);
    // Up from the first option goes back to the search box.
    if (search && i <= 0 && e.key === "ArrowUp") return list.current?.querySelector("input")?.focus();
    // Down from the search box goes to the picked option, or to the first one found.
    if (i < 0 && !query.trim()) return (opts.find((o) => o.dataset.value === value) ?? opts[0])?.focus();
    opts[Math.max(0, Math.min(opts.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  };

  const button = (
    <button ref={field} type="button" id={id} role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open}
      value={value} disabled={disabled} title={arrow ? label : undefined} className={`${arrow ? "fld-btn" : inside ? "sel" : "fld sel"}${className ? ` ${className}` : ""}`} style={style}
      onClick={() => (open ? close() : show())}
      onKeyDown={(e) => { if (open && (e.key === "Escape" || e.key === "Tab")) keys(e); else if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); e.stopPropagation(); show(); } }}>
      {!arrow && current?.swatch && <Swatch colour={current.swatch} />}
      {!arrow && <span className="sel-name" data-placeholder={!current || undefined}>{current?.label ?? placeholder ?? ""}</span>}
      <Icon name="down" />
    </button>
  );
  const items = shown.map((o) => (
    <button key={o.value} type="button" role="option" aria-selected={o.value === value} data-value={o.value} disabled={o.disabled} className="mi"
      onClick={() => pick(o)}>
      {o.swatch && <Swatch colour={o.swatch} />}<span className="cut">{o.label}</span>
      {o.mark && <span className="pill" data-warn>{o.mark}</span>}
      {o.value === value && <Icon name="check" />}
    </button>
  ));
  return (
    <>
      {inside ? (
        <span className="fld fld-mask" data-disabled={disabled || undefined}>
          {button}
          {onClear && !disabled && <FieldButton icon="close" label={t("common.clear")} onClick={() => { onClear(); field.current?.focus(); }} />}
          {actions}
        </span>
      ) : button}
      {open && inPhone(field.current, search ? (
        <div ref={list} data-search className="menu sel-list" onKeyDown={keys}>
          <div className="sel-search"><SearchField label={search} value={query} onChange={(q) => { setQuery(q); if (list.current) list.current.scrollTop = 0; }} width="100%" /></div>
          <div role="listbox" aria-label={name} data-select>{items}</div>
          {!shown.length && <p role="status" className="sel-none">{t("common.nothing_found")}</p>}
        </div>
      ) : <div ref={list} role="listbox" aria-label={name} data-select className="menu sel-list" onKeyDown={keys}>
        {/* An option, so the list can be read and Escape closes it. */}
        {options.length || !none ? items : <p role="option" aria-selected={false} aria-disabled tabIndex={-1} className="sel-none">{none}</p>}
      </div>)}
    </>
  );
}

/** On a phone the list lies over the whole screen: the drawer with its field would cut it off and fade it. */
const inPhone = (field: HTMLElement | null, list: ReactElement) => { const phone = field?.closest(".ph"); return phone ? createPortal(list, phone) : list; };

function Swatch({ colour }: { colour: string }) {
  return <span aria-hidden="true" className="menu-swatch" data-none={colour === "transparent" || undefined} style={{ background: colour }} />;
}
