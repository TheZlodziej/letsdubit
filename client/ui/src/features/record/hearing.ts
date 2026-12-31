// What Record plays, and how loud each sound is (DUB-202).
import type { IconName } from "../../components/Icon";

/** The scene with your take, the video as it is, your take, the line's original voice, or both voices. */
export type Mode = "dubbed" | "original" | "mine" | "voice" | "both";

interface About { icon: IconName; /** Plays your take. */ take: boolean; /** Plays the line's own voice, which not every line has. */ voice: boolean }

export const MODES: Record<Mode, About> = {
  dubbed: { icon: "dubbed", take: true, voice: false },
  original: { icon: "video", take: false, voice: false },
  mine: { icon: "mic", take: true, voice: false },
  voice: { icon: "person", take: false, voice: true },
  both: { icon: "users", take: true, voice: true },
};

/** Which modes the line can be heard in. */
export const canHear = (mode: Mode, has: { take: boolean; voice: boolean }) => (has.take || !MODES[mode].take) && (has.voice || !MODES[mode].voice);

/** The mode that plays: the one picked while the line can be heard in it, else the original until there's a take. */
export const modeNow = (picked: Mode | null, has: { take: boolean; voice: boolean }): Mode =>
  picked && canHear(picked, has) ? picked : has.take ? "dubbed" : "original";

/** The video's own sound, the scene without the character, and the line's own voice, 0 to 1 each. */
export interface Levels { video: number; without: number; voice: number }

/** The original under a dubbed line whose voice can't be taken out: 15 dB down, as Export has it at first. */
const UNDER = 10 ** (-15 / 20);

export function levels(mode: Mode, during: boolean, hasWithout: boolean): Levels {
  if (mode === "mine") return { video: 0, without: 0, voice: 0 };
  if (MODES[mode].voice) return { video: 0, without: 0, voice: 1 };
  if (mode === "original" || !during) return { video: 1, without: 0, voice: 0 };
  return hasWithout ? { video: 0, without: 1, voice: 0 } : { video: UNDER, without: 0, voice: 0 };
}

/** One step from `was` toward `want`, at most `step` for each sound. */
export function toward(was: Levels, want: Levels, step: number): Levels {
  const go = (a: number, b: number) => a + Math.max(-step, Math.min(step, b - a));
  return { video: go(was.video, want.video), without: go(was.without, want.without), voice: go(was.voice, want.voice) };
}
