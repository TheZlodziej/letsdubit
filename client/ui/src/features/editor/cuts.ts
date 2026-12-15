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
