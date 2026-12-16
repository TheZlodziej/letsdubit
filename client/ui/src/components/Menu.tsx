import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./Icon";

export interface MenuItem {
  label: string;
  icon: IconName;
  onSelect?: () => void;
  /** A submenu that opens beside it (Merge into, Jakub 16 Dec). */
  items?: MenuItem[];
  disabled?: boolean;
  /** Shown in red, after a divider (Delete). */
  danger?: boolean;
}

/**
 * A menu at a point (right-click) or under a button. Arrow keys move,
 * Enter picks, Escape or a click elsewhere closes it.
 */
export function Menu({ label, items, at, onClose }: { label: string; items: MenuItem[]; at: { x: number; y: number }; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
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
            <Icon name={it.icon} />{it.label}
            {it.items && <span className="mi-more"><Icon name="right" size={14} /></span>}
          </button>
          {it.items && open === it.label && (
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
  useEffect(() => {
    // Near the window's right edge it opens to the left instead.
    if (box.current && box.current.getBoundingClientRect().right > innerWidth) box.current.dataset.left = "";
    owner.current = document.activeElement as HTMLElement;
    box.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, []);
  const close = () => { back(); owner.current?.focus(); };
  return (
    <div ref={box} role="menu" aria-label={label} className="menu submenu">
      <Items items={items} onClose={onClose} back={close} />
    </div>
  );
}
