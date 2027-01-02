// Where in the video a recording belongs (DUB-213): the microphone's sound and the video's picture, by the page's clock.
import type { Recording } from "../../ports";

/** A take has this much from before its line: some begin early. */
export const LEAD_MS = 500;
/** And this much from after Stop, as the microphone gives it (`TAIL_MS` in adapters/browser). */
export const AFTER_MS = 150;
/** A video that just began to play doesn't say where it is yet. */
const SETTLE_MS = 500;
/** How many looks at the video count: about the last second. */
const LOOKS = 60;
const ENOUGH = 10;
/** One that stood and went on at least this much later than before was waiting: the sound of that time isn't the take's.
 *  Safari's does this for 0.3 to 0.5 s, also within a line. */
const WAIT_MS = 100;
/** Where the sound of a wait is cut out, one side fades into the other, so it doesn't click. */
const JOIN_MS = 10;
/** A video whose clock stays this long has stopped. One that is only slow goes on. */
const STOOD_MS = 1000;

export interface Wait { ms: number; forMs: number }

/** Learns where the video is on the page's clock: what it says on one frame can be wrong by a few. */
export class VideoClock {
  private looks: number[] = [];
  private last = -1;
  private since: number | null = null;
  /** Since when it says the same. */
  private still: number | null = null;
  /** How much the page was ahead of it when it last moved. */
  private late = 0;
  /** Where it waited, and how much later it went on. */
  readonly waits: Wait[] = [];
  private waited = 0;

  /** The video is at `ms` of the project at `page`. */
  see(ms: number, page: number) {
    if (ms <= this.last) { this.still ??= page; return; }
    const late = page - ms, more = late - this.late;
    if (this.still !== null && more >= WAIT_MS) {
      this.waits.push({ ms: this.last, forMs: more });
      this.waited += more;
    }
    this.late = late;
    this.still = null;
    this.last = ms;
    this.since ??= page;
    if (page - this.since >= SETTLE_MS) this.looks = [...this.looks.slice(1 - LOOKS), late - this.waited];
  }

  /** When the video's start was, on the page's clock, as if it never waited; null until that is known. */
  zero(): number | null {
    if (this.looks.length < ENOUGH) return null;
    return [...this.looks].sort((a, b) => a - b)[this.looks.length >> 1];
  }

  /** Where the video stopped by itself; null while it plays. */
  stoodAt(page: number): number | null {
    return this.zero() !== null && this.still !== null && page - this.still >= STOOD_MS ? this.last : null;
  }
}

/** The part of a recording that is the line's take, and where it starts in the project. `zero`: when the project's start was,
 *  on the page's clock; `endMs`: where the take ends, at the latest; `waits`: where the video waited, whose sound is left out. */
export function placed(rec: Recording, zero: number, line: { startMs: number }, endMs: number, waits: readonly Wait[] = []): { startMs: number; rec: Recording } {
  const at = rec.fromMs! - zero, { rate } = rec;
  const index = (ms: number) => Math.max(0, Math.min(rec.samples.length, Math.round(((ms - at) * rate) / 1000)));
  let from = Math.max(0, line.startMs - LEAD_MS), waited = 0;
  const pieces: { first: number; last: number; waited: number }[] = [];
  for (const wait of [...waits, { ms: endMs, forMs: 0 }]) {
    const to = Math.min(wait.ms, endMs);
    const first = index(from + waited), last = index(to + waited);
    if (to > from && last > first) pieces.push({ first, last, waited });
    from = Math.max(from, to);
    waited += wait.forMs;
  }
  if (!pieces.length) return { startMs: Math.round(from), rec: { rate, samples: rec.samples.slice(0, 0) } };
  const samples = new Float32Array(pieces.reduce((n, p) => n + p.last - p.first, 0));
  let n = 0;
  pieces.forEach((p, i) => {
    samples.set(rec.samples.subarray(p.first, p.last), n);
    const before = pieces[i - 1], join = before ? Math.min(Math.round((JOIN_MS * rate) / 1000), p.last - p.first) : 0;
    for (let k = 0; k < join; k++) samples[n + k] += (rec.samples[before.last + k] - samples[n + k]) * (1 - k / join);
    n += p.last - p.first;
  });
  return { startMs: Math.max(0, Math.round(at + (pieces[0].first * 1000) / rate - pieces[0].waited)), rec: { rate, samples } };
}
