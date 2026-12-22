import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./Icon";

export interface MenuItem {
  label: string;
  icon: IconName;
  onSelect?: () => void;
  /** A submenu that opens beside it (Merge into, Jakub 16 Dec). */
  items?: MenuItem[];
  disabled?: boolean;
  /** A square in this colour in place of the icon (a character, Jakub 17 Dec 03:37). */
  swatch?: string;
  /** Shown in red, after a divider (Delete). */
  danger?: boolean;
}

/**
 * A menu at a point (right-click) or under a button. Arrow keys move,
 * Enter picks, Escape or a click elsewhere closes it.
 */
export function Menu({ label, items, at, onClose }: { label: string; items: MenuItem[]; at: { x: number; y: number }; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // Focus goes back where it was when the menu closes (B29).
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      const f = document.activeElement;
      if (opener?.isConnected && (!f || f === document.body || box.current?.contains(f))) opener.focus();
    };
  }, []);
  useEffect(() => {
    const first = box.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    first?.focus();
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", key);
    addEventListener("blur", onClose);
    return () => { removeEventListener("pointerdown", away, true); removeEventListener("keydown", key); removeEventListener("blur", onClose); };
  }, [onClose]);
  // Keep it on screen.
  const x = Math.min(at.x, innerWidth - 230);
  const y = Math.min(at.y, innerHeight - 40 * items.length - 16);
  return (
    <div ref={box} role="menu" aria-label={label} className="menu" style={{ left: Math.max(4, x), top: Math.max(40, y) }}>
      <Items items={items} onClose={onClose} />
    </div>
  );
}

/** One level of items; a submenu opens on hover, click, Enter or the right arrow, and closes on the left arrow. */
function Items({ items, onClose, back }: { items: MenuItem[]; onClose: () => void; back?: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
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
    <div ref={list} onKeyDown={move}>
      {items.map((it) => (
        <div key={it.label} style={it.items ? { position: "relative" } : undefined} onPointerEnter={() => setOpen(it.items ? it.label : null)}>
          {it.danger && <div role="separator" className="menu-sep" />}
          <button type="button" role="menuitem" className={it.danger ? "mi danger" : "mi"} disabled={it.disabled}
            aria-haspopup={it.items ? "menu" : undefined} aria-expanded={it.items ? open === it.label : undefined}
            onKeyDown={(e) => { if (it.items && e.key === "ArrowRight") { e.preventDefault(); setOpen(it.label); } }}
            onClick={() => { if (it.items) return setOpen(it.label); onClose(); it.onSelect?.(); }}>
            {it.swatch ? <span aria-hidden="true" className="menu-swatch" data-none={it.swatch === "transparent" || undefined} style={{ background: it.swatch }} /> : <Icon name={it.icon} />}{it.label}
            {it.items && <span className="mi-more"><Icon name="forward" size={14} /></span>}
          </button>
          {it.items && open === it.label && (
            <Sub label={it.label} items={it.items} onClose={onClose} back={() => setOpen(null)} />
          )}
        </div>
      ))}
    </div>
  );
}

const EDGE = 4;

/** Puts a submenu where it fits: to the left near the right edge, moved up near the bottom, and scrolling when taller than the window. */
export function place(el: HTMLElement) {
  if (el.getBoundingClientRect().right > innerWidth - EDGE) {
    el.dataset.left = "";
    // No room on the left either: the side with more room.
    const l = el.getBoundingClientRect();
    if (l.left < EDGE && l.left < innerWidth - l.right) delete el.dataset.left;
  }
  const r = el.getBoundingClientRect();
  const room = innerHeight - 2 * EDGE;
  if (r.height > room) {
    el.style.maxHeight = `${room}px`;
    el.style.overflowY = "auto";
  }
  const top = Math.max(EDGE, Math.min(r.top, innerHeight - EDGE - Math.min(r.height, room)));
  if (top !== r.top) el.style.top = `${-5 + top - r.top}px`;
}

function Sub({ label, items, onClose, back }: { label: string; items: MenuItem[]; onClose: () => void; back: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const owner = useRef<HTMLElement | null>(null);
  // It stays inside the window (Jakub, 16 Dec: "it sometimes goes off the screen").
  useLayoutEffect(() => {
    const el = box.current;
    if (el) place(el);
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
