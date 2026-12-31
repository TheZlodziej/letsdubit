// What Record plays, and how loud each sound is (DUB-202, DUB-207).
import type { IconName } from "../../components/Icon";

/** The scene with both voices, with only your take, the video as it is, your take, or the line's original voice. */
export type Mode = "both" | "dubbed" | "original" | "mine" | "voice";

interface About { icon: IconName; /** Plays your take. */ take: boolean; /** Plays the line's own voice, which not every line has. */ voice: boolean; /** Plays the scene without the character. */ scene: boolean }

export const MODES: Record<Mode, About> = {
  both: { icon: "users", take: true, voice: true, scene: true },
  dubbed: { icon: "dubbed", take: true, voice: false, scene: true },
  original: { icon: "video", take: false, voice: false, scene: false },
  mine: { icon: "mic", take: true, voice: false, scene: false },
  voice: { icon: "person", take: false, voice: true, scene: false },
};

/** What the line has: a take, its own voice, and the scene without its character. */
export interface Has { take: boolean; voice: boolean; without: boolean }

/** Which modes the line can be heard in. Dubbed video does without the scene's own sound: it turns the original down. */
export const canHear = (mode: Mode, has: Has) =>
  (has.take || !MODES[mode].take) && (has.voice || !MODES[mode].voice) && (has.without || mode !== "both");

/** The mode that plays: the one picked while the line can be heard in it, else the original until there's a take. */
export const modeNow = (picked: Mode | null, has: Has): Mode =>
  picked && canHear(picked, has) ? picked : canHear("both", has) ? "both" : has.take ? "dubbed" : "original";

/** The video's own sound, the scene without the character, and the line's own voice, 0 to 1 each. */
export interface Levels { video: number; without: number; voice: number }

/** The original under a dubbed line whose voice can't be taken out: 15 dB down, as Export has it at first. */
const UNDER = 10 ** (-15 / 20);

export function levels(mode: Mode, during: boolean, hasWithout: boolean, /** How loud the original voice is in Both voices. */ voice: number): Levels {
  if (mode === "mine") return { video: 0, without: 0, voice: 0 };
  if (mode === "voice") return { video: 0, without: 0, voice: 1 };
  if (mode === "original" || !during) return { video: 1, without: 0, voice: 0 };
  return hasWithout ? { video: 0, without: 1, voice: mode === "both" ? voice : 0 } : { video: UNDER, without: 0, voice: 0 };
}

/** One step from `was` toward `want`, at most `step` for each sound. */
export function toward(was: Levels, want: Levels, step: number): Levels {
  const go = (a: number, b: number) => a + Math.max(-step, Math.min(step, b - a));
  return { video: go(was.video, want.video), without: go(was.without, want.without), voice: go(was.voice, want.voice) };
}
