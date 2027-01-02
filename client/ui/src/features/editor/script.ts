// The editor's draft: pure changes to a script. Saving checks it again in core.
import type { Character, Line, Script } from "../../ports";
import { t } from "../../language";

/** Same order as core's PALETTE. */
export const PALETTE = ["#9270ED", "#E6579F", "#2FBAA4", "#EC8443", "#4F8EF7", "#3FB950", "#D29922", "#E5534B"];
const LINE_MIN_MS = 200;
const NEW_LINE_MS = 2000;

/** A version 4 UUID, like core's ids (DUB-60), also where a browser has no crypto.randomUUID (plain http). */
export function newId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const sorted = (lines: Line[]) => [...lines].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** With this many, Add is off (Jakub, 2 Jan: "Make it 20 actually"). A project that has more still opens and saves. */
export const CHARACTERS_MAX = 20;

/** "Character N" with the first free N, and the first colour nobody has. */
export function addCharacter(s: Script, id: string = newId()): [Script, Character] {
  const taken = (n: string) => s.characters.some((c) => c.name.toLowerCase() === n.toLowerCase());
  let n = 1;
  while (taken(t("timeline.person", { n }))) n++;
  const colour = PALETTE.find((p) => !s.characters.some((c) => c.colour.toUpperCase() === p)) ?? PALETTE[s.characters.length % PALETTE.length];
  const c = { id, name: t("timeline.person", { n }), colour };
  return [{ ...s, characters: [...s.characters, c] }, c];
}

export function setColour(s: Script, id: string, colour: string): Script {
  return { ...s, characters: s.characters.map((c) => (c.id === id ? { ...c, colour: colour.toUpperCase() } : c)) };
}

/** Gives all of `from`'s lines to `into` and removes `from` (two names found for one person). */
export function mergeCharacters(s: Script, from: string, into: string): Script {
  return {
    characters: s.characters.filter((c) => c.id !== from),
    lines: s.lines.map((l) => (l.character === from ? { ...l, character: into } : l)),
  };
}

export function renameCharacter(s: Script, id: string, name: string): Script {
  return { ...s, characters: s.characters.map((c) => (c.id === id ? { ...c, name } : c)) };
}

/** Removes the character; its lines stay, said by nobody. */
export function removeCharacter(s: Script, id: string): Script {
  return {
    characters: s.characters.filter((c) => c.id !== id),
    lines: s.lines.map((l) => (l.character === id ? { ...l, character: null } : l)),
  };
}

/** A 2 s line from the playhead (pulled back so it fits before the end). */
export function addLine(s: Script, atMs: number, lengthMs: number, character: string | null, id: string = newId()): [Script, Line] | null {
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

/** Start and end, kept at least 0.2 s apart and inside the video. */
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

/**
 * Cuts the line at `atMs` (at least 0.2 s from either end) into two. The words
 * are shared out by time; the first part keeps the line's id.
 */
export function splitLine(s: Script, id: string, atMs: number, newIdent: string = newId()): [Script, Line] | null {
  const l = s.lines.find((x) => x.id === id);
  const at = Math.round(atMs);
  if (!l || at - l.startMs < LINE_MIN_MS || l.endMs - at < LINE_MIN_MS) return null;
  const words = l.text.split(/\s+/).filter(Boolean);
  const k = Math.round((words.length * (at - l.startMs)) / (l.endMs - l.startMs));
  const second = { ...l, id: newIdent, startMs: at, text: words.slice(k).join(" ") };
  const first = { ...l, endMs: at, text: words.slice(0, k).join(" ") };
  return [{ ...s, lines: sorted([...s.lines.filter((x) => x.id !== id), first, second]) }, second];
}

/** The same character's next line. */
export function nextOfCharacter(s: Script, l: Line): Line | undefined {
  return s.lines.slice(s.lines.findIndex((x) => x.id === l.id) + 1).find((x) => x.character === l.character);
}

/**
 * Joins the picked lines into the first of them: from the earliest start to the
 * latest end, texts in time order. Lines not picked stay as they are.
 */
/** Merges the lines into `into` (the first of `ids` when not given): it keeps its character, takes them all in. */
export function mergeLines(s: Script, ids: string[], into: string = ids[0]): Script | null {
  const picked = s.lines.filter((l) => ids.includes(l.id));
  const first = picked.find((l) => l.id === into) ?? picked[0];
  if (picked.length < 2 || !first) return null;
  const joined = {
    ...first,
    character: first.character ?? picked.find((l) => l.character)?.character ?? null,
    startMs: Math.min(...picked.map((l) => l.startMs)),
    endMs: Math.max(...picked.map((l) => l.endMs)),
    text: picked.map((l) => l.text).filter(Boolean).join(" "),
  };
  return { ...s, lines: sorted(s.lines.filter((l) => l.id === first.id || !ids.includes(l.id)).map((l) => (l.id === first.id ? joined : l))) };
}

export function removeLines(s: Script, ids: string[]): Script {
  return { ...s, lines: s.lines.filter((l) => !ids.includes(l.id)) };
}

/** The nearest edge of another line, or the playhead, within `withinMs`; null when there is none. */
export function near(s: Script, ms: number, skip: string, playheadMs: number, withinMs: number): number | null {
  let best: number | null = null, gap = withinMs;
  for (const t of [playheadMs, ...s.lines.filter((l) => l.id !== skip).flatMap((l) => [l.startMs, l.endMs])]) {
    if (Math.abs(t - ms) <= gap) { gap = Math.abs(t - ms); best = t; }
  }
  return best;
}

/** `near`, else `ms`. */
export const snap = (s: Script, ms: number, skip: string, playheadMs: number, withinMs: number): number => near(s, ms, skip, playheadMs, withinMs) ?? ms;

/** Where a moved line starts: with whichever of its ends is nearer to something, or where it is when neither is near (B19). */
export function snapMove(s: Script, l: Line, startMs: number, playheadMs: number, withinMs: number): number {
  const len = l.endMs - l.startMs;
  const byStart = near(s, startMs, l.id, playheadMs, withinMs), end = near(s, startMs + len, l.id, playheadMs, withinMs);
  const byEnd = end === null ? null : end - len;
  if (byStart === null || byEnd === null) return byStart ?? byEnd ?? startMs;
  return Math.abs(byStart - startMs) <= Math.abs(byEnd - startMs) ? byStart : byEnd;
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

const sameLine = (a: Line, b: Line) => a === b || (a.id === b.id && a.character === b.character && a.startMs === b.startMs && a.endMs === b.endMs && a.text === b.text);
const sameCharacter = (a: Character, b: Character) => a === b || (a.id === b.id && a.name === b.name && a.colour === b.colour);
const all = <T>(a: T[], b: T[], same: (x: T, y: T) => boolean) => a === b || (a.length === b.length && a.every((x, i) => same(x, b[i])));

/** Compared field by field: it runs on every key typed, also with thousands of lines (B33). */
export const sameScript = (a: Script, b: Script) => all(a.characters, b.characters, sameCharacter) && all(a.lines, b.lines, sameLine);

/** Whether `s` is what is saved. Saving takes off the spaces around a line's text, so they aren't a change (B18). */
export const isSaved = (s: Script, saved: Script) =>
  all(s.characters, saved.characters, sameCharacter) && all(s.lines, saved.lines, (a, b) => sameLine(a, b) || sameLine({ ...a, text: a.text.trim() }, { ...b, text: b.text.trim() }));

/** `saved` with each text as it is in `s` where only the spaces around it differ: one may still be typed (B18). */
export function asTyped(saved: Script, s: Script): Script {
  const now = new Map(s.lines.map((l) => [l.id, l.text]));
  return { ...saved, lines: saved.lines.map((l) => { const text = now.get(l.id); return text !== undefined && text !== l.text && text.trim() === l.text.trim() ? { ...l, text } : l; }) };
}

/** The first line that is new or different in `to`; none when characters came or went, as the change was theirs (B37). */
export function changedLine(from: Script, to: Script): Line | null {
  const ids = (s: Script) => s.characters.map((c) => c.id).join();
  if (ids(from) !== ids(to)) return null;
  const before = new Map(from.lines.map((l) => [l.id, l]));
  return to.lines.find((l) => { const was = before.get(l.id); return !was || !sameLine(was, l); }) ?? null;
}

/** A copied line: its character by name, so it can be pasted in another project. */
export interface CopiedLine { character: string | null; startMs: number; endMs: number; text: string }

/** The lines with these ids, in time order. */
export function copyLines(s: Script, ids: string[]): CopiedLine[] {
  const name = (id: string | null) => s.characters.find((c) => c.id === id)?.name ?? null;
  return s.lines.filter((l) => ids.includes(l.id)).map((l) => ({ character: name(l.character), startMs: l.startMs, endMs: l.endMs, text: l.text }));
}

/**
 * Puts copied lines in from `atMs`, the gaps between them kept, pulled back so
 * the last one ends inside the video. Characters are found by name, any case;
 * a name nobody has is Unassigned.
 */
export function pasteLines(s: Script, copied: CopiedLine[], atMs: number, lengthMs: number): [Script, Line[]] | null {
  if (!copied.length || lengthMs < LINE_MIN_MS) return null;
  const first = Math.min(...copied.map((l) => l.startMs)), last = Math.max(...copied.map((l) => l.endMs));
  const from = clamp(Math.round(atMs), 0, Math.max(0, lengthMs - (last - first)));
  const who = (n: string | null) => (n === null ? null : s.characters.find((c) => c.name.toLowerCase() === n.toLowerCase())?.id ?? null);
  const made = copied
    .map((l) => ({ id: newId(), character: who(l.character), startMs: from + l.startMs - first, endMs: Math.min(lengthMs, from + l.endMs - first), text: l.text }))
    .filter((l) => l.endMs - l.startMs >= LINE_MIN_MS);
  if (!made.length) return null;
  return [{ ...s, lines: sorted([...s.lines, ...made]) }, made];
}

/** Copies the lines to right after the last of them; with no room before the video's end, right before the first (DUB-88). */
export function duplicateLines(s: Script, ids: string[], lengthMs: number): [Script, Line[]] | null {
  const from = copyLines(s, ids);
  const first = Math.min(...from.map((l) => l.startMs)), last = Math.max(...from.map((l) => l.endMs));
  return pasteLines(s, from, last + (last - first) <= lengthMs ? last : first - (last - first), lengthMs);
}
