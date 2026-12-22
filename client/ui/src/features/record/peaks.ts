import type { Recording } from "../../ports";

/** Loudness bytes a second, as for the original's waveform. */
const PER_SECOND = 50;

/** Quieter than this doesn't show on a waveform: about one step of its 256. */
const QUIETEST_DB = -48;

/** How tall a loudness (0..1) is drawn, 0..1: in decibels, as it's heard. Drawn as it is, ordinary speech into a
 *  microphone (0.02 to 0.1) was a flat line (Jakub, 22 Dec: "its almost flat - especially when live recording"). */
export function drawn(v: number): number {
  return v <= 0 ? 0 : Math.max(0, 1 - (20 * Math.log10(Math.min(1, v))) / QUIETEST_DB);
}

/** A recording's loudness: the loudest sample of each 1/50 s, 0 to 255 (DUB-26). */
export function peaks(rec: Recording): Uint8Array {
  const step = rec.rate / PER_SECOND;
  const out = new Uint8Array(Math.ceil(rec.samples.length / step));
  for (let i = 0; i < out.length; i++) {
    let top = 0;
    const end = Math.min(rec.samples.length, Math.round((i + 1) * step));
    for (let k = Math.round(i * step); k < end; k++) top = Math.max(top, Math.abs(rec.samples[k]));
    out[i] = Math.min(255, Math.round(top * 255));
  }
  return out;
}
