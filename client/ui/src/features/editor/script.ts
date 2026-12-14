// The editor's draft: pure changes to a script. Saving checks it again in core.
import type { Character, Line, Script } from "../../ports";

/** Same order as core's PALETTE. */
export const PALETTE = ["#9270ED", "#E6579F", "#2FBAA4", "#EC8443", "#4F8EF7", "#3FB950", "#D29922", "#E5534B"];
export const LINE_MIN_MS = 200;
export const NEW_LINE_MS = 2000;

export const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const sorted = (lines: Line[]) => [...lines].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** "Character N" with the first free N, and the first colour nobody has. */
export function addCharacter(s: Script, id = newId()): [Script, Character] {
  const taken = (n: string) => s.characters.some((c) => c.name.toLowerCase() === n.toLowerCase());
  let n = 1;
  while (taken(`Character ${n}`)) n++;
  const colour = PALETTE.find((p) => !s.characters.some((c) => c.colour.toUpperCase() === p)) ?? PALETTE[s.characters.length % PALETTE.length];
  const c = { id, name: `Character ${n}`, colour };
  return [{ ...s, characters: [...s.characters, c] }, c];
}

export function renameCharacter(s: Script, id: string, name: string): Script {
  return { ...s, characters: s.characters.map((c) => (c.id === id ? { ...c, name } : c)) };
}

/** The next palette colour after the character's own. */
export function nextColour(s: Script, id: string): Script {
  return {
    ...s,
    characters: s.characters.map((c) => (c.id === id ? { ...c, colour: PALETTE[(PALETTE.indexOf(c.colour.toUpperCase()) + 1) % PALETTE.length] } : c)),
  };
}

/** Removes the character; its lines stay, said by nobody. */
export function removeCharacter(s: Script, id: string): Script {
  return {
    characters: s.characters.filter((c) => c.id !== id),
    lines: s.lines.map((l) => (l.character === id ? { ...l, character: null } : l)),
  };
}

/** A 2 s line from the playhead (pulled back so it fits before the end). */
export function addLine(s: Script, atMs: number, lengthMs: number, character: string | null, id = newId()): [Script, Line] | null {
  if (lengthMs < LINE_MIN_MS) return null;
  const startMs = clamp(Math.round(atMs), 0, Math.max(0, lengthMs - NEW_LINE_MS));
  const l = { id, character, startMs, endMs: Math.min(startMs + NEW_LINE_MS, lengthMs), text: "" };
  return [{ ...s, lines: sorted([...s.lines, l]) }, l];
}

export function removeLine(s: Script, id: string): Script {
  return { ...s, lines: s.lines.filter((l) => l.id !== id) };
}

export function updateLine(s: Script, id: string, change: Partial<Pick<Line, "character" | "text">>): Script {
  return { ...s, lines: s.lines.map((l) => (l.id === id ? { ...l, ...change } : l)) };
}

/** In and Out, kept at least 0.2 s apart and inside the video. */
export function setIn(s: Script, id: string, ms: number): Script {
  return timed(s, id, (l) => ({ ...l, startMs: clamp(Math.round(ms), 0, l.endMs - LINE_MIN_MS) }));
}

export function setOut(s: Script, id: string, ms: number, lengthMs: number): Script {
  return timed(s, id, (l) => ({ ...l, endMs: clamp(Math.round(ms), l.startMs + LINE_MIN_MS, lengthMs) }));
}

/** Moves the whole line, keeping its length, inside the video. */
export function moveLine(s: Script, id: string, startMs: number, lengthMs: number): Script {
  return timed(s, id, (l) => {
    const d = l.endMs - l.startMs;
    const a = clamp(Math.round(startMs), 0, Math.max(0, lengthMs - d));
    return { ...l, startMs: a, endMs: a + d };
  });
}

function timed(s: Script, id: string, f: (l: Line) => Line): Script {
  return { ...s, lines: sorted(s.lines.map((l) => (l.id === id ? f(l) : l))) };
}

/** 12400 → "0:12.4"; 3 723 000 → "1:02:03.0". */
export function clock(ms: number): string {
  const t = Math.max(0, Math.round(ms / 100));
  const tenths = t % 10, sec = Math.floor(t / 10) % 60, min = Math.floor(t / 600) % 60, h = Math.floor(t / 36000);
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${String(min).padStart(2, "0")}:${ss}.${tenths}` : `${min}:${ss}.${tenths}`;
}

/** Reads "1:02:03.5", "12:03", "0:12.4" or "12.4" (seconds); null when it isn't a time. */
export function parseClock(text: string): number | null {
  const m = text.trim().match(/^(?:(?:(\d+):)?(\d{1,2}):)?(\d{1,2}|\d+)(?:[.,](\d{1,3}))?$/);
  if (!m) return null;
  const [, h, min, sec, frac] = m;
  if ((min !== undefined || h !== undefined) && Number(sec) > 59) return null;
  if (h !== undefined && Number(min) > 59) return null;
  const ms = ((Number(h ?? 0) * 60 + Number(min ?? 0)) * 60 + Number(sec)) * 1000 + (frac ? Math.round(Number(`0.${frac}`) * 1000) : 0);
  return ms;
}

export const sameScript = (a: Script, b: Script) => JSON.stringify(a) === JSON.stringify(b);
