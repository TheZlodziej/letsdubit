/**
 * A time you can't type wrong: only digits go in, filled from the right like a
 * timer (1, 13, 1:30, 13:05, 1:30:50), and on leaving it the time is kept
 * between `min` and `max`. Empty means `empty` (the start or the end).
 */
import { useLayoutEffect, useState } from "react";

/** Digits typed so far, shown as m:ss or h:mm:ss. */
export function timerText(digits: string): string {
  if (!digits) return "";
  const d = digits.padStart(3, "0");
  const s = d.slice(-2), rest = d.slice(0, -2);
  if (rest.length <= 2) return `${Number(rest)}:${s}`;
  return `${Number(rest.slice(0, -2))}:${rest.slice(-2)}:${s}`;
}

/** The digits as a time (60 s and over carry on: 1:90 is 2:30). */
export function timerMs(digits: string): number {
  const d = digits.padStart(6, "0");
  return ((Number(d.slice(0, -4)) * 60 + Number(d.slice(-4, -2))) * 60 + Number(d.slice(-2))) * 1000;
}

/** A time as the digits that show it (whole seconds). */
export function msDigits(ms: number): string {
  const t = Math.floor(ms / 1000);
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  const text = h ? `${h}${String(m).padStart(2, "0")}${String(s).padStart(2, "0")}` : `${m}${String(s).padStart(2, "0")}`;
  return text.replace(/^0+/, "");
}

export function ClipTime({ id, value, onChange, min, max, empty, label }: {
  id: string; value: number | null; onChange: (ms: number | null) => void;
  min: number; max: number; empty: number; label?: string;
}) {
  const [digits, setDigits] = useState(value === null ? "" : msDigits(value));
  // Before the field can be typed in: a late effect once wiped what was typed (clip-cut and youtube-import tests, under load).
  useLayoutEffect(() => { setDigits(value === null ? "" : msDigits(value)); }, [value]);
  const settle = () => {
    if (!digits) return onChange(null);
    const ms = Math.min(max, Math.max(min, timerMs(digits)));
    setDigits(msDigits(ms));
    onChange(ms === empty ? null : ms);
  };
  return (
    <input id={id} aria-label={label} className="fld mono" inputMode="numeric" autoComplete="off"
      placeholder={timerText(msDigits(empty)) || "0:00"} value={timerText(digits)}
      onChange={(e) => setDigits(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 6))}
      onBlur={settle} onKeyDown={(e) => { if (e.key === "Enter") settle(); }} />
  );
}
