import { useEffect, useLayoutEffect, useRef } from "react";
import { Icon, type IconName } from "./Icon";
import { placeAt, placeBeside } from "./onScreen";
import { useEscape } from "./useEscape";
import { openedFrom } from "./useModal";
import { useSubmenu } from "./useSubmenu";

export interface MenuItem {
  label: string;
  icon: IconName;
  onSelect?: () => void;
  /** A submenu that opens beside it (Merge into, Jakub 16 Dec). */
  items?: MenuItem[];
  disabled?: boolean;
  /** A square in this colour in place of the icon (a character, Jakub 17 Dec 03:37). */
  swatch?: string;
  /** Shown in red (Stop); the last item also after a divider (Delete). */
  danger?: boolean;
}

/** Where a menu opens: its corner; `over` is the top of the button it belongs to, to open above that where there is no room under it. */
export interface MenuPlace { x: number; y: number; over?: number }

/** Under a button, its right edge at the button's. */
export const under = (button: Element): MenuPlace => { const r = button.getBoundingClientRect(); return { x: r.right - 210, y: r.bottom + 4, over: r.top - 4 }; };

/**
 * A menu at a point (right-click) or under a button. Arrow keys move,
 * Enter picks, Escape or a click elsewhere closes it.
 */
export function Menu({ label, items, at, onClose }: { label: string; items: MenuItem[]; at: MenuPlace; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<HTMLElement | null>(null);
  // Focus goes back where it was when the menu closes (B29).
  useEffect(() => {
    const opener = from.current = document.activeElement as HTMLElement | null;
    openedFrom(box.current!, opener);
    return () => {
      const f = document.activeElement;
      if (opener?.isConnected && (!f || f === document.body || box.current?.contains(f))) opener.focus();
    };
  }, []);
  useEffect(() => {
    const first = box.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    first?.focus();
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    addEventListener("pointerdown", away, true);
    addEventListener("blur", onClose);
    return () => { removeEventListener("pointerdown", away, true); removeEventListener("blur", onClose); };
  }, [onClose]);
  useEscape(onClose);
  // Tab goes on from what opened it (DUB-217).
  const tab = (e: React.KeyboardEvent) => { if (e.key === "Tab") { from.current?.focus(); onClose(); } };
  // Keep it on screen, also when the window gets smaller.
  useLayoutEffect(() => {
    const place = () => { if (box.current) placeAt(box.current, at); };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [at.x, at.y, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={box} role="menu" aria-label={label} className="menu" onKeyDown={tab}>
      <Items items={items} onClose={onClose} />
    </div>
  );
}

/** One level of items; a submenu opens on hover, click, Enter or the right arrow, and closes on the left arrow. */
function Items({ items, onClose, back }: { items: MenuItem[]; onClose: () => void; back?: () => void }) {
  const { open, setOpen, crossing, stay, over } = useSubmenu();
  const list = useRef<HTMLDivElement>(null);
  const move = (e: React.KeyboardEvent) => {
    const own = [...(list.current?.querySelectorAll<HTMLButtonElement>(":scope > div > button:not(:disabled)") ?? [])];
    if (!own.includes(document.activeElement as HTMLButtonElement)) return;
    if (e.key === "ArrowLeft" && back) { e.preventDefault(); e.stopPropagation(); back(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    e.stopPropagation();
    const i = own.indexOf(document.activeElement as HTMLButtonElement);
    own[(i + (e.key === "ArrowDown" ? 1 : own.length - 1)) % own.length]?.focus();
  };
  return (
    <div ref={list} onKeyDown={move} data-crossing={crossing || undefined} onPointerLeave={stay}>
      {items.map((it, i) => (
        <div key={it.label} style={it.items ? { position: "relative" } : undefined}
          onPointerEnter={(e) => over(it.items && !it.disabled ? it.label : null, e, true)} onPointerMove={(e) => over(it.items && !it.disabled ? it.label : null, e, false)}>
          {it.danger && i === items.length - 1 && <div role="separator" className="menu-sep" />}
          <button type="button" role="menuitem" className={it.danger ? "mi danger" : "mi"} disabled={it.disabled}
            aria-haspopup={it.items ? "menu" : undefined} aria-expanded={it.items ? open === it.label && !it.disabled : undefined}
            onKeyDown={(e) => { if (it.items && e.key === "ArrowRight") { e.preventDefault(); setOpen(it.label); } }}
            onClick={() => { if (it.items) return setOpen(it.label); onClose(); it.onSelect?.(); }}>
            {it.swatch ? <span aria-hidden="true" className="menu-swatch" data-none={it.swatch === "transparent" || undefined} style={{ background: it.swatch }} /> : <Icon name={it.icon} />}<span className="cut">{it.label}</span>
            {it.items && <span className="mi-more"><Icon name="forward" size={14} /></span>}
          </button>
          {it.items && !it.disabled && open === it.label && (
            <Sub label={it.label} items={it.items} onClose={onClose} back={() => setOpen(null)} />
          )}
        </div>
      ))}
    </div>
  );
}

function Sub({ label, items, onClose, back }: { label: string; items: MenuItem[]; onClose: () => void; back: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const owner = useRef<HTMLElement | null>(null);
  // It stays inside the window (Jakub, 16 Dec: "it sometimes goes off the screen").
  useLayoutEffect(() => {
    const el = box.current;
    if (el) placeBeside(el);
  }, []);
  useEffect(() => {
    // The item that opened it, to go back to (B29).
    owner.current = box.current?.parentElement?.querySelector<HTMLElement>(":scope > button") ?? null;
    box.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, []);
  const close = () => { back(); owner.current?.focus(); };
  return (
    <div ref={box} role="menu" aria-label={label} className="menu submenu">
      <Items items={items} onClose={onClose} back={close} />
    </div>
  );
}
