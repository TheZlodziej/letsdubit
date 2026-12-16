import type { Recording } from "../../ports";

/** Loudness bytes a second, as for the original's waveform. */
export const PER_SECOND = 50;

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
