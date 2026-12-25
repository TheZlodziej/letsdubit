// When a take starts and stops, and which line comes next (DUB-11).
import type { Character, Line, LineTake } from "../../ports";

/** The countdown before the line. The video plays under it, as much of it as there is before the line. */
export const PRE_ROLL_MS = 3000;
/** Recording goes on this long after the line, for a late finish. */
export const TAIL_MS = 1000;

interface Cue { fromMs: number; recordMs: number; stopMs: number }

export function cue(line: { startMs: number; endMs: number }): Cue {
  return { fromMs: Math.max(0, line.startMs - PRE_ROLL_MS), recordMs: line.startMs, stopMs: line.endMs + TAIL_MS };
}

/** 3, 2, 1 up to the line, also from before the video's start (DUB-100); null before it and once recording starts. */
export function countdown(c: Cue, nowMs: number): number | null {
  if (nowMs < c.recordMs - PRE_ROLL_MS || nowMs >= c.recordMs) return null;
  return Math.ceil((c.recordMs - nowMs) / 1000);
}

/** The line has a take to use in the video, kept or not; also one left for later after it was recorded (DUB-123). */
export const taken = (t: LineTake) => t.state === "kept" || t.state === "recorded" || (t.state === "later" && t.startMs != null);

const todo = (t: LineTake) => t.state !== "kept" && t.state !== "later";

/** The line to open on: the first one without a kept take. */
export function firstLine(takes: LineTake[]): string | null {
  return (takes.find((t) => t.state !== "kept") ?? takes[0])?.line ?? null;
}

/** The next line still to do after `current`, then from the top; lines left for later last, each once: not those in
 *  `offered`, which Record came back to already (DUB-123). null when nothing is left. */
export function nextLine(takes: LineTake[], current: string, offered: ReadonlySet<string> = new Set()): string | null {
  const at = takes.findIndex((t) => t.line === current);
  const order = [...takes.slice(at + 1), ...takes.slice(0, at + 1)].filter((t) => t.line !== current);
  return (order.find(todo) ?? order.find((t) => t.state === "later" && !offered.has(t.line)))?.line ?? null;
}

/**
 * One character at a time (DUB-26): the takes ordered by character, each character's lines in time order.
 * Characters go in the order they first speak; lines nobody says go last. Takes of other lines are left out.
 */
export function byCharacter(takes: LineTake[], lines: Pick<Line, "id" | "character" | "startMs">[], characters: Pick<Character, "id">[]): LineTake[] {
  const of = new Map(lines.map((l) => [l.id, l]));
  const first = new Map<string, number>();
  for (const l of [...lines].sort((a, b) => a.startMs - b.startMs)) if (l.character && !first.has(l.character)) first.set(l.character, first.size);
  const rank = (id: string) => {
    const c = of.get(id)?.character;
    return c && first.has(c) ? first.get(c)! : c && characters.some((x) => x.id === c) ? first.size : Number.MAX_SAFE_INTEGER;
  };
  return takes.filter((t) => of.has(t.line)).map((t, i) => ({ t, i })).sort((a, b) => rank(a.t.line) - rank(b.t.line) || a.i - b.i).map(({ t }) => t);
}
