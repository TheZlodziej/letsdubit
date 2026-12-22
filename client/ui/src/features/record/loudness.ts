// How loud speech is and a take brought to it, as client/core/src/level.rs does (DUB-64). The host makes the take that is
// kept; this is only what a player sees and hears in Record before it goes there.
import type { Recording } from "../../ports";

const STEP_S = 0.05;
/** Steps 20 dB under the loud part are pauses. */
const PAUSE_BELOW = 0.01;
const SILENCE = 0.001;
const MAX_GAIN = 10;
const PEAK = 0.97;

/** The RMS of the speech's 50 ms steps, without its pauses; null for silence. */
export function speech({ rate, samples }: Recording): number | null {
  const step = Math.max(1, Math.floor(rate * STEP_S));
  const powers: number[] = [];
  for (let i = 0; i < samples.length; i += step) {
    const end = Math.min(samples.length, i + step);
    let sum = 0;
    for (let k = i; k < end; k++) sum += samples[k] * samples[k];
    powers.push(sum / (end - i));
  }
  if (!powers.length) return null;
  powers.sort((a, b) => a - b);
  const loud = powers[Math.floor(((powers.length - 1) * 95) / 100)];
  if (loud < SILENCE * SILENCE) return null;
  const spoken = powers.filter((p) => p >= loud * PAUSE_BELOW);
  return Math.sqrt(spoken.reduce((a, b) => a + b, 0) / spoken.length);
}

/** The recording turned up or down to `target`, at most 20 dB and never clipping. */
export function matched(rec: Recording, target: number): Recording {
  const now = speech(rec);
  if (now == null) return rec;
  let peak = 0;
  for (const s of rec.samples) peak = Math.max(peak, Math.abs(s));
  const gain = Math.min(Math.max(1 / MAX_GAIN, Math.min(MAX_GAIN, target / now)), PEAK / peak);
  return { rate: rec.rate, samples: rec.samples.map((s) => s * gain) };
}
