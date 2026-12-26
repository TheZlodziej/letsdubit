import { useRef } from "react";
import { holdCursor } from "../../components/holdCursor";

/**
 * A bar between two areas: drag it, or focus it and use the arrow keys, to resize.
 * `value` is the size of the area it resizes; `sign` is -1 when dragging toward
 * that area grows it (a bar above the area).
 */
export function Splitter({ label, value, min, max, axis, sign = 1, onChange }: {
  label: string; value: number; min: number; max: number; axis: "x" | "y"; sign?: 1 | -1; onChange: (v: number) => void;
}) {
  const start = useRef<{ p: number; v: number } | null>(null);
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  const pos = (e: React.PointerEvent) => (axis === "x" ? e.clientX : e.clientY);
  const [less, more] = axis === "x" ? (sign > 0 ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"]) : sign > 0 ? ["ArrowUp", "ArrowDown"] : ["ArrowDown", "ArrowUp"];
  return (
    <div role="separator" aria-orientation={axis === "x" ? "vertical" : "horizontal"} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
      tabIndex={0} className={`splitter${axis === "y" ? " h" : ""}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId); e.currentTarget.classList.add("drag");
        holdCursor(axis === "x" ? "ew-resize" : "ns-resize");
        // From the size it's drawn at, which a small window can hold under the saved one (B23).
        const area = (sign > 0 ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling)?.getBoundingClientRect();
        const shown = area && (axis === "x" ? area.width : area.height);
        start.current = { p: pos(e), v: shown ? clamp(shown) : value };
      }}
      onPointerMove={(e) => { const s = start.current; if (s) onChange(clamp(s.v + sign * (pos(e) - s.p))); }}
      onPointerUp={(e) => { start.current = null; e.currentTarget.classList.remove("drag"); }}
      onKeyDown={(e) => {
        const d = e.key === less ? -16 : e.key === more ? 16 : 0;
        if (d) { e.preventDefault(); onChange(clamp(value + d)); }
      }} />
  );
}
