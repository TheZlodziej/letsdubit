// Cutting parts out of the video from the timeline (DUB-17). The timeline shows
// playback time; the project keeps parts in the whole video's time.

export type Span = [number, number];
const MIN = 1000;

/** Spans in order, overlapping ones joined. */
export function joined(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * The parts of the whole video left after removing `removed` (playback time)
 * from what `parts` play. Bits shorter than 1 s go too.
 */
export function partsWithout(parts: Span[], removed: Span[]): Span[] {
  // Whole milliseconds in and out: the desktop app refuses anything else (Jakub, 20 Dec).
  const whole = (spans: Span[]) => spans.map(([a, b]) => [Math.round(a), Math.round(b)] as Span);
  parts = whole(parts);
  removed = whole(removed);
  // Each removed span, in the whole video's time (it may cross a join of two parts).
  const gone: Span[] = [];
  for (const [ra, rb] of joined(removed)) {
    let at = 0;
    for (const [a, b] of parts) {
      const from = Math.max(ra, at), to = Math.min(rb, at + (b - a));
      if (to > from) gone.push([a + (from - at), a + (to - at)]);
      at += b - a;
    }
  }
  let left = parts.map(([a, b]) => [a, b] as Span);
  for (const [ga, gb] of gone) {
    left = left.flatMap(([a, b]): Span[] => (gb <= a || ga >= b ? [[a, b] as Span] : [[a, Math.min(b, ga)] as Span, [Math.max(a, gb), b] as Span]).filter(([x, y]) => y - x >= MIN));
  }
  return left;
}

/**
 * What cutting `cuts` (playback time) does to a line: null when it goes, else the
 * part of it that stays (its first stretch, ended at a cut), as the core does it.
 */
export function afterCuts(startMs: number, endMs: number, cuts: Span[]): Span | null {
  let left: Span[] = [[startMs, endMs]];
  for (const [a, b] of cuts) {
    left = left.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y] as Span] : [[x, Math.min(y, a)] as Span, [Math.max(x, b), y] as Span]).filter(([p, q]) => q > p));
  }
  const first = left[0];
  return first && first[1] - first[0] >= 200 ? first : null;
}

/**
 * The playback time `partsWithout` really takes out: the marked cuts, plus any bit under 1 s
 * they leave (between two cuts, or before a join or an end), so the preview and the Save
 * question match what the new video does (DUB-18).
 */
export function effectiveCuts(parts: Span[], cuts: Span[]): Span[] {
  if (!cuts.length) return [];
  const kept = partsWithout(parts, cuts);
  // Where each kept piece plays now (old playback time).
  const playing: Span[] = [];
  let at = 0;
  for (const [a, b] of parts) {
    for (const [ka, kb] of kept) {
      const x = Math.max(a, ka), y = Math.min(b, kb);
      if (y > x) playing.push([at + (x - a), at + (y - a)]);
    }
    at += b - a;
  }
  const out: Span[] = [];
  let from = 0;
  for (const [x, y] of joined(playing)) {
    if (x > from) out.push([from, x]);
    from = y;
  }
  if (at > from) out.push([from, at]);
  return out;
}

/** Where a time (playback, outside the cuts) lands once the cuts are taken out (B3). */
export function shifted(ms: number, cuts: Span[]): number {
  return ms - cuts.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, ms) - a), 0);
}
