// The sounds that play beside a line's video: the take, the background, the voices.

/** How far a sound beside the video may be from it before it's put right. */
const OUT_OF_STEP_MS = 80;

/** Silent also where a page can't set the volume (an iPhone). */
export const sound = (a: HTMLMediaElement, level: number) => {
  a.volume = level;
  a.muted = a.volume === 0;
};

/** Keeps a sound beside the video in step with it, at `ms` of its own time. */
export function follow(a: HTMLAudioElement, ms: number) {
  // It can end before the video does. There it stays silent: put right or played on every frame, it froze the page on
  // the Mac (DUB-190). Its length isn't a number until it has loaded.
  const endMs = a.duration * 1000;
  if (ms < 0 || ms > endMs) return a.pause();
  if (ms > endMs - OUT_OF_STEP_MS) return;
  if (Math.abs(a.currentTime * 1000 - ms) > OUT_OF_STEP_MS) a.currentTime = ms / 1000;
  if (a.paused) a.play()?.catch?.(() => {});
}
