import { useRef, useState } from "react";
import { holdCursor } from "./holdCursor";
import { t } from "../language";
import { store, stored } from "./stored";

// The Name column of Projects (Jakub, 17 Dec 15:11) and Library (Jakub, 26 Dec 10:50): flexible until it's resized, then
// that width, kept. It keeps room for a few words when the window is narrow (DUB-18: names vanished).
const NAME_MIN = 160, NAME_MAX = 2000;

export function useNameWidth(table: string): [number | null, (width: number) => void] {
  const key = `letsdubit.${table}.nameWidth`;
  const [width, setWidth] = useState(() => { const n = Number(stored(key)); return n >= NAME_MIN && n <= NAME_MAX ? n : null; });
  return [width, (w) => { setWidth(w); store(key, String(w)); }];
}

/** Name, the other columns by their smallest widths (and share of the room, when it isn't by width), and the row's three buttons. In a wide window the others share the room
 *  with Name, so Name can take it from them (DUB-160); at most all of it, so the table never scrolls sideways (DUB-51).
 *  At their smallest they fit the 960 px window with the sidebar open and a scrollbar (DUB-162). */
export const nameColumns = (name: number | null, others: (number | [number, number])[]) => ({
  gridTemplateColumns: `minmax(160px, ${name ? `${name}px` : "1fr"}) ${others.map((o) => { const [w, share] = typeof o === "number" ? [o, o / 300] : o; return `minmax(${w}px, ${share}fr)`; }).join(" ")} 92px`,
  columnGap: 8,
});

/** The Name title's right edge: drag it, or focus it and use the arrow keys. */
export function NameResize({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const clamp = (v: number) => Math.max(NAME_MIN, Math.min(NAME_MAX, Math.round(v)));
  return (
    <span role="separator" aria-orientation="vertical" aria-label={t("sort.resize")} aria-valuemin={NAME_MIN} aria-valuemax={NAME_MAX}
      aria-valuenow={value ?? undefined} tabIndex={0} className="col-resize"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        holdCursor("ew-resize");
        start.current = { x: e.clientX, w: e.currentTarget.parentElement!.getBoundingClientRect().width };
      }}
      onPointerMove={(e) => { const s = start.current; if (s) onChange(clamp(s.w + e.clientX - s.x)); }}
      onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }}
      onKeyDown={(e) => {
        const d = e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0;
        if (!d) return;
        e.preventDefault();
        // The width kept can be more than there is room for.
        onChange(clamp(Math.min(value ?? NAME_MAX, e.currentTarget.parentElement!.getBoundingClientRect().width) + d));
      }} />
  );
}
