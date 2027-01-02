// The sounds that play beside a line's video: the take, the background, the voices.

/** How far a sound beside the video may be from it before it's put right. Each time in a row that didn't help it may be
 *  further, so one that can't be right doesn't stutter on and on. */
const OUT_OF_STEP_MS = 40;
const MORE_MS = 20;
/** One further away than this is put right at once. */
const FAR_MS = 500;
/** A sound doesn't begin or go on from a place this close to its end. */
const END_MS = 80;
/** How long a sound that was started or moved takes until it says where it really is. */
const SETTLE_MS = 250;
/** How late a sound comes after it's told to play, until each has shown its own (DUB-213). */
const LAG_MS = 70;
const LAG_MAX_MS = 300;
/** A video whose clock stays this long has stopped. Safari's can stand for 0.25 s while the video plays on. */
const STOOD_MS = 400;

interface Pace { ms: number; lag: number; outMs: number; until: number; learnt: boolean }
const paces = new WeakMap<HTMLMediaElement, Pace>();
const seen = new WeakMap<HTMLMediaElement, { time: number; at: number; moves: boolean }>();

/** Silent also where a page can't set the volume (an iPhone). */
export const sound = (a: HTMLMediaElement, level: number) => {
  a.volume = level;
  a.muted = a.volume === 0;
};

/** Whether the video stands still, asked on every frame: it's still starting, jumping or waiting for its file. What plays
 *  beside it waits too, or it would run ahead (DUB-213). */
export function stands(v: HTMLMediaElement): boolean {
  const was = seen.get(v), now = performance.now(), time = v.currentTime;
  if (!was || v.seeking || time < was.time) {
    seen.set(v, { time, at: now, moves: false });
    return true;
  }
  if (time > was.time) Object.assign(was, { time, at: now, moves: true });
  return !was.moves || now - was.at > STOOD_MS;
}

/** The video is about to play from where it is. */
export const starts = (v: HTMLMediaElement) => { seen.set(v, { time: v.currentTime, at: performance.now(), moves: false }); };

/** Keeps a sound beside the video in step with it, at `ms` of its own time. */
export function follow(a: HTMLAudioElement, ms: number) {
  let pace = paces.get(a);
  if (!pace) paces.set(a, (pace = { ms, lag: LAG_MS, outMs: OUT_OF_STEP_MS, until: 0, learnt: true }));
  const was = pace.ms;
  pace.ms = ms;
  // It can end before the video does. There it stays silent: put right or played on every frame, it froze the page on
  // the Mac (DUB-190). Its length isn't a number until it has loaded.
  const endMs = a.duration * 1000;
  if (ms < -pace.lag || ms > endMs) return a.pause();
  const to = () => Math.max(0, ms + pace.lag);
  if (to() > endMs - END_MS) return;
  const now = performance.now();
  const put = () => { a.currentTime = to() / 1000; pace.until = now + SETTLE_MS; pace.learnt = false; };
  if (a.paused) {
    pace.outMs = OUT_OF_STEP_MS;
    put();
    // Moved again before it began to play: the next frame plays it from there.
    a.play()?.catch?.(() => {});
    return;
  }
  // The video's clock stands: that doesn't say where the sound should be.
  if (ms === was) return;
  const late = ms - a.currentTime * 1000;
  if (now < pace.until && Math.abs(late) < FAR_MS) return;
  if (!pace.learnt && Math.abs(late) < FAR_MS) {
    pace.learnt = true;
    pace.lag = Math.max(0, Math.min(LAG_MAX_MS, pace.lag + late));
  }
  if (Math.abs(late) <= pace.outMs) return;
  pace.outMs += MORE_MS;
  put();
}
