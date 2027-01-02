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
/** Safari's clock can stand for 0.25 s while the video plays on, and then jump to where the video is. So after a stand this
 *  long, the video has stopped only if it's still this much later than before when it has moved on for this long. */
const PAUSE_MS = 200;
const BEHIND_MS = 100;
const CATCH_UP_MS = 250;
/** A video whose clock stays this long has stopped. One that is only slow goes on. */
const STOOD_MS = 1000;

/** Learns where the video is on the page's clock: what it says on one frame can be wrong by a few. */
export class VideoClock {
  private looks: number[] = [];
  private last = -1;
  private since: number | null = null;
  /** Since when it says the same. */
  private still: number | null = null;
  /** How much the page was ahead of it when it last moved. */
  private late = 0;
  /** Where it stood, until it catches up; `from`: when it moved on. */
  private stood: { ms: number; late: number; from: number } | null = null;

  /** The video is at `ms` of the project at `page`. */
  see(ms: number, page: number) {
    if (ms <= this.last) { this.still ??= page; return; }
    if (this.still !== null && page - this.still >= PAUSE_MS) this.stood ??= { ms: this.last, late: this.late, from: page };
    this.late = page - ms;
    if (this.stood && this.late - this.stood.late < BEHIND_MS) this.stood = null;
    this.still = null;
    this.last = ms;
    this.since ??= page;
    if (page - this.since >= SETTLE_MS) this.looks = [...this.looks.slice(1 - LOOKS), page - ms];
  }

  /** When the video's start was, on the page's clock; null until that is known. */
  zero(): number | null {
    if (this.looks.length < ENOUGH) return null;
    return [...this.looks].sort((a, b) => a - b)[this.looks.length >> 1];
  }

  /** Where the video stopped by itself; null while it plays. */
  stoodAt(page: number): number | null {
    if (this.zero() === null) return null;
    if (this.stood && page - this.stood.from >= CATCH_UP_MS) return this.stood.ms;
    return this.still !== null && page - this.still >= STOOD_MS ? this.stood?.ms ?? this.last : null;
  }
}

/** The part of a recording that is the line's take, and where it starts in the project. `zero`: when the project's start was,
 *  on the page's clock; `endMs`: where the take ends, at the latest. */
export function placed(rec: Recording, zero: number, line: { startMs: number }, endMs: number): { startMs: number; rec: Recording } {
  const at = rec.fromMs! - zero;
  const index = (ms: number) => Math.max(0, Math.min(rec.samples.length, Math.round(((ms - at) * rec.rate) / 1000)));
  const first = index(Math.max(0, line.startMs - LEAD_MS));
  return {
    startMs: Math.max(0, Math.round(at + (first * 1000) / rec.rate)),
    rec: { rate: rec.rate, samples: rec.samples.slice(first, index(endMs)) },
  };
}
