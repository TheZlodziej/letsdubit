// All your takes back to back (DUB-209): which part of the video plays for each line.
import type { Line, LineTake } from "../../ports";
import { TAIL_MS, taken } from "./cue";
import { AFTER_MS } from "./timing";

/** The video plays this long before a line. */
const LEAD_MS = 1000;

export interface RowPart {
  line: Line;
  /** The take's number, for its sound. */
  number: number;
  /** In the video: where the part plays, and the take in it. */
  fromMs: number;
  toMs: number;
  takeMs: number;
  /** The take isn't heard after this, also when it was moved later; it can be past `toMs`, over the next line. */
  stopMs: number;
  /** Where the part begins in the row. */
  atMs: number;
}

/** The lines with a take here, in the video's order. Lines close to each other play on without a jump or a repeat. */
export function inARow(lines: Line[], takes: LineTake[]): RowPart[] {
  const own = [...lines].sort((a, b) => a.startMs - b.startMs).flatMap((line) => {
    const t = takes.find((x) => x.line === line.id);
    if (!t || !taken(t) || t.startMs == null || t.number == null) return [];
    const takeMs = t.startMs + t.offsetMs;
    return [{ line, number: t.number, takeMs, begin: Math.max(0, Math.min(line.startMs, takeMs)), stopMs: line.endMs + TAIL_MS + AFTER_MS + Math.max(0, t.offsetMs) }];
  });
  const row: RowPart[] = [];
  own.forEach(({ begin, ...part }, i) => {
    const last = row.at(-1), next = own[i + 1];
    const fromMs = Math.max(0, begin - LEAD_MS, last ? Math.min(last.toMs, begin) : 0);
    const toMs = next ? Math.max(part.line.endMs, Math.min(part.stopMs, next.begin)) : part.stopMs;
    row.push({ ...part, fromMs, toMs, atMs: last ? last.atMs + last.toMs - last.fromMs : 0 });
  });
  return row;
}

/** How long the row is. */
export const rowLength = (row: RowPart[]): number => { const last = row.at(-1); return last ? last.atMs + last.toMs - last.fromMs : 0; };

/** The part that plays at `ms` of the row. */
export const partAt = (row: RowPart[], ms: number): number => Math.max(0, row.filter((p) => p.atMs <= ms).length - 1);
