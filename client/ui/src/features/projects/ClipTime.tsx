/**
 * A time you can't type wrong: only digits go in, filled from the right like a
 * timer (1, 13, 1:30, 13:05, 1:30:50), and on leaving it a time past `max` is
 * `max`. Empty means `empty` (the start or the end). `onLook` hears the time in
 * it while the field is used.
 */
import { useLayoutEffect, useState } from "react";
import { Field } from "../../components/Field";
import { UseDefault } from "../../components/UseDefault";

/** Digits typed so far, shown as m:ss or h:mm:ss. */
function timerText(digits: string): string {
  if (!digits) return "";
  const d = digits.padStart(3, "0");
  const s = d.slice(-2), rest = d.slice(0, -2);
  if (rest.length <= 2) return `${Number(rest)}:${s}`;
  return `${Number(rest.slice(0, -2))}:${rest.slice(-2)}:${s}`;
}

/** The digits as a time (60 s and over carry on: 1:90 is 2:30). */
function timerMs(digits: string): number {
  const d = digits.padStart(6, "0");
  return ((Number(d.slice(0, -4)) * 60 + Number(d.slice(-4, -2))) * 60 + Number(d.slice(-2))) * 1000;
}

/** A time as the digits that show it, in whole seconds rounded as `length` does, so both show the same (finding 81). */
function msDigits(ms: number): string {
  const t = Math.round(ms / 1000);
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  const text = h ? `${h}${String(m).padStart(2, "0")}${String(s).padStart(2, "0")}` : `${m}${String(s).padStart(2, "0")}`;
  return text.replace(/^0+/, "");
}

export function ClipTime({ id, value, onChange, onLook, max, empty, bad }: {
  id: string; value: number | null; onChange: (ms: number | null) => void;
  onLook: (ms: number) => void; max: number; empty: number; /** What's wrong with it. */ bad?: string;
}) {
  const [digits, setDigits] = useState(value === null ? "" : msDigits(value));
  // Before the field can be typed in: a late effect once wiped what was typed (clip-cut and youtube-import tests, under load).
  useLayoutEffect(() => { setDigits(value === null ? "" : msDigits(value)); }, [value]);
  // Typed as `empty` is shown, it is `empty`: the end may be a part of a second after or before it.
  const timeOf = (typed: string) => (typed && typed !== msDigits(empty) ? Math.min(max, timerMs(typed)) : empty);
  const settle = () => {
    if (!digits) return onChange(null);
    const ms = timeOf(digits);
    setDigits(msDigits(ms));
    onChange(ms === empty ? null : ms);
  };
  return (
    <Field id={id} aria-invalid={!!bad || undefined} aria-describedby={bad ? `${id}-e` : undefined} mono inputMode="numeric" autoComplete="off"
      placeholder={timerText(msDigits(empty)) || "0:00"} value={timerText(digits)}
      onFocus={() => onLook(timeOf(digits))}
      onChange={(e) => { const typed = e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 6); setDigits(typed); onLook(timeOf(typed)); }}
      onBlur={settle} onKeyDown={(e) => { if (e.key === "Enter") settle(); }}
      actions={<UseDefault disabled={!digits} onClick={() => { setDigits(""); onChange(null); onLook(empty); }} />} />
  );
}
