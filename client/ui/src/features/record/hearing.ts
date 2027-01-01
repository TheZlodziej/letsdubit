// How loud each sound in Record is (DUB-202, DUB-207).

/** A line's sounds beside its video, each with a slider of its own. */
export const PARTS = ["background", "voice", "others"] as const;
export type Part = (typeof PARTS)[number];

/** The video's own sound and the line's parts, 0 to 1 each. */
export type Levels = Record<Part | "video", number>;

/** The original under a dubbed line whose voice can't be taken out: 15 dB down, as Export has it at first. */
const UNDER = 10 ** (-15 / 20);

/** The parts as their sliders say; for a line without them the whole video, turned down while it's `dubbed` over. */
export const levels = (apart: boolean, set: Levels, dubbed: boolean): Levels =>
  apart ? { ...set, video: 0 } : { video: set.video * (dubbed ? UNDER : 1), background: 0, voice: 0, others: 0 };

/** One step from `was` toward `want`, at most `step` for each sound. */
export function toward(was: Levels, want: Levels, step: number): Levels {
  const go = (of: keyof Levels) => was[of] + Math.max(-step, Math.min(step, want[of] - was[of]));
  return { video: go("video"), background: go("background"), voice: go("voice"), others: go("others") };
}
