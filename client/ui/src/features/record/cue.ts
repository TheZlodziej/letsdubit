// When a take starts and stops, and which line comes next (DUB-11).
import type { LineTake } from "../../ports";

/** The video plays this long before the line, with a countdown. */
export const PRE_ROLL_MS = 3000;
/** Recording goes on this long after the line, for a late finish. */
export const TAIL_MS = 1000;

export interface Cue { fromMs: number; recordMs: number; stopMs: number }

export function cue(line: { startMs: number; endMs: number }): Cue {
  return { fromMs: Math.max(0, line.startMs - PRE_ROLL_MS), recordMs: line.startMs, stopMs: line.endMs + TAIL_MS };
}

/** 3, 2, 1 during the pre-roll; null before it and once recording starts. */
export function countdown(c: Cue, nowMs: number): number | null {
  if (nowMs < c.fromMs || nowMs >= c.recordMs) return null;
  return Math.ceil((c.recordMs - nowMs) / 1000);
}

const todo = (t: LineTake) => t.state !== "kept" && t.state !== "later";

/** The line to open on: the first one without a kept take. */
export function firstLine(takes: LineTake[]): string | null {
  return (takes.find((t) => t.state !== "kept") ?? takes[0])?.line ?? null;
}

/** The next line still to do after `current`, then from the top; lines left for later last; null when all are kept. */
export function nextLine(takes: LineTake[], current: string): string | null {
  const at = takes.findIndex((t) => t.line === current);
  const order = [...takes.slice(at + 1), ...takes.slice(0, at + 1)].filter((t) => t.line !== current);
  return (order.find(todo) ?? order.find((t) => t.state === "later"))?.line ?? null;
}
