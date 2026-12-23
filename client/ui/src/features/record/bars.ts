import { drawn } from "./peaks";

/** Bars across the cue, for Original and Your take alike (Jakub, 17 Dec 03:51: "more like original but more dense"). */
export const BARS = 160;

/** The loudest value (0..1) in each bar's time; bars with nothing in them stay at rest (0). */
export function barsOf(from: number, span: number, pts: Iterable<[number, number]>, count = BARS): number[] {
  const out = new Array<number>(count).fill(0);
  for (const [t, v] of pts) {
    const i = Math.floor(((t - from) / span) * count);
    if (i >= 0 && i < count && v > out[i]) out[i] = v;
  }
  return out;
}

/** 50 values a second (0..255) from `at`, as [ms, 0..1]. */
export function* fifty(w: Uint8Array, at: number, upTo = w.length): Generator<[number, number]> {
  for (let k = 0; k < Math.min(upTo, w.length); k++) yield [at + k * 20, w[k] / 255];
}

export const barHeight = (v: number) => `${2 + drawn(v) * 30}px`;
