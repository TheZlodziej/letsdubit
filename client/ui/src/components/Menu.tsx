import { useEffect, useRef } from "react";
import { Icon, type IconName } from "./Icon";

export interface MenuItem {
  label: string;
  icon: IconName;
  onSelect: () => void;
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
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
  };
  return (
    <div ref={box} role="menu" aria-label={label} className="menu" style={{ left: Math.max(4, x), top: Math.max(40, y) }} onKeyDown={move}>
      {items.map((it) => (
        <div key={it.label}>
          {it.danger && <div role="separator" className="menu-sep" />}
          <button type="button" role="menuitem" className={it.danger ? "mi danger" : "mi"} disabled={it.disabled}
            onClick={() => { onClose(); it.onSelect(); }}>
            <Icon name={it.icon} />{it.label}
          </button>
        </div>
      ))}
    </div>
  );
}
