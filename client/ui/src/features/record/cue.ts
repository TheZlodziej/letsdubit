// When a take starts and stops, and which line comes next (DUB-11). Stubs until phase 6.
import type { LineTake } from "../../ports";

export const PRE_ROLL_MS = 0;
export const TAIL_MS = 0;

export interface Cue { fromMs: number; recordMs: number; stopMs: number }

export function cue(_line: { startMs: number; endMs: number }): Cue {
  throw new Error("DUB-11: not built yet");
}

export function countdown(_cue: Cue, _nowMs: number): number | null {
  throw new Error("DUB-11: not built yet");
}

export function firstLine(_takes: LineTake[]): string | null {
  throw new Error("DUB-11: not built yet");
}

export function nextLine(_takes: LineTake[], _current: string): string | null {
  throw new Error("DUB-11: not built yet");
}
