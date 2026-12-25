import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Field, StepButton } from "./Field";

/**
 * A value with its unit, between − and +, that can be typed: pressed, it shows only the number (Jakub, 25 Dec: "I'd also like to be able
 * the value in the input not just the slider"). Enter or leaving the field keeps it, brought between `min` and `max`;
 * Escape, or something that isn't a number, puts back what was there.
 */
export function ValueField({ label, value, text, min, max, step, jump, onChange, disabled, actions }: {
  label: string;
  /** In the unit it's typed in; null is no number (No limit). */
  value: number | null;
  /** The value with its unit. */
  text: string;
  min: number; max: number;
  /** The smallest difference kept. */
  step: number;
  /** How much − and + change it. */
  jump: number;
  onChange: (value: number) => void; disabled?: boolean; actions?: ReactNode;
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
    const number = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)/.exec(typed ?? "")?.[1].replace(",", ".");
    if (number === undefined) return value;
    const n = Math.min(max, Math.max(min, Number((Math.round(Number(number) / step) * step).toFixed(3))));
    if (n !== value) onChange(n);
    return n;
  };
  const tidy = (n: number) => Number(n.toFixed(3));
  const down = value === null ? max : value > min ? tidy(Math.max(min, value - jump)) : undefined;
  const up = value !== null && value < max ? tidy(Math.min(max, value + jump)) : undefined;
  return (
    <Field inputRef={input} className="fld-num" aria-label={label} inputMode="decimal" autoComplete="off" disabled={disabled} value={typed ?? text}
      start={<StepButton name={label} to={down} onChange={onChange} />} actions={<><StepButton up name={label} to={up} onChange={onChange} />{actions}</>}
      // The press would move the cursor off the selected number.
      onMouseDown={(e) => { if (!typing) { e.preventDefault(); input.current?.focus(); } }}
      placeholder={text} onFocus={() => start(value)} onBlur={() => { keep(); setTyped(null); }} onChange={(e) => setTyped(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); start(keep()); }
        // With nothing typed, Escape closes the dialog as everywhere.
        if (e.key === "Escape" && typing && typed !== (value === null ? "" : String(value))) { e.preventDefault(); e.stopPropagation(); start(value); }
      }} />
  );
}
