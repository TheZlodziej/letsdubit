import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Field } from "./Field";

/**
 * A value with its unit that can be typed: pressed, it shows only the number (Jakub, 25 Dec: "I'd also like to be able
 * the value in the input not just the slider"). Enter or leaving the field keeps it, brought between `min` and `max`;
 * Escape, or something that isn't a number, puts back what was there.
 */
export function ValueField({ label, value, text, min, max, step, onChange, disabled, actions, className = "", leave = false, "data-moved": moved }: {
  label: string;
  /** In the unit it's typed in; null is no number (No limit). */
  value: number | null;
  /** The value with its unit. */
  text: string;
  min: number; max: number;
  /** The smallest difference kept. */
  step: number;
  onChange: (value: number) => void; disabled?: boolean; actions?: ReactNode; className?: string;
  /** Enter leaves the field, so the screen's keys work again. */
  leave?: boolean;
  "data-moved"?: true;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const typing = typed !== null;
  // Counts the times all of it is selected.
  const [all, setAll] = useState(0);
  useLayoutEffect(() => { if (all) input.current?.select(); }, [all]);
  const start = (n: number | null) => { setTyped(n === null ? "" : String(n)); setAll((x) => x + 1); };
  /** What the field has now. */
  const keep = () => {
    const said = /^\s*([-−+]?)\s*(\d+(?:[.,]\d*)?|[.,]\d+)/.exec(typed ?? "");
    // A minus means something only where the value can be below zero.
    const number = said && (min < 0 || !said[1]) ? `${/[-−]/.test(said[1]) ? "-" : ""}${said[2].replace(",", ".")}` : undefined;
    if (number === undefined) return value;
    const n = Math.min(max, Math.max(min, Number((Math.round(Number(number) / step) * step).toFixed(3))));
    if (n !== value) onChange(n);
    return n;
  };
  return (
    <Field inputRef={input} className={`fld-num ${className}`.trim()} data-moved={moved} aria-label={label} inputMode={min < 0 ? "text" : "decimal" /* an iPhone's has no minus (DUB-216) */} autoComplete="off" disabled={disabled} value={typed ?? text} actions={actions}
      // The press would move the cursor off the selected number.
      onMouseDown={(e) => { if (!typing) { e.preventDefault(); input.current?.focus(); } }}
      placeholder={text} onFocus={() => start(value)} onBlur={() => { keep(); setTyped(null); }} onChange={(e) => setTyped(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); if (leave) input.current?.blur(); else start(keep()); }
        // With nothing typed, Escape closes the dialog as everywhere.
        if (e.key === "Escape" && typing && typed !== (value === null ? "" : String(value))) { e.preventDefault(); e.stopPropagation(); start(value); }
      }} />
  );
}
