import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { drawn } from "./peaks";

/** Every waveform's bars, here and in the line editor: 3px wide, one each 4px (as .rec-wave in app.css). */
export const BAR = 3, STEP = 4;

/** How loud (0..1) it is from one time to another, in the video's ms. */
export type Sound = [from: number, to: number, loud: number];

/** Loudness bytes (50 a second) from `at`, as sounds. */
export function* fifty(w: Uint8Array, at: number, upTo = w.length): Generator<Sound> {
  for (let k = 0; k < Math.min(upTo, w.length); k++) yield [at + k * 20, at + (k + 1) * 20, w[k] / 255];
}

/** The mic's levels as they came in: each lasts until the next. */
export function* asHeard(levels: [at: number, loud: number][]): Generator<Sound> {
  for (let k = 0; k < levels.length; k++) yield [levels[k][0], levels[k + 1]?.[0] ?? levels[k][0], levels[k][1]];
}

/** The loudest sound (0..1) in each whole bar that fits in `width` px; bars with nothing in them stay at rest (0).
 *  A sound is in the bar it starts in, and in any bars after it that end before the next sound starts. */
function barsOf(sounds: Iterable<Sound>, from: number, span: number, width: number): number[] {
  const out = new Array<number>(Math.floor((width + STEP - BAR) / STEP)).fill(0);
  const bar = (ms: number) => (((ms - from) / span) * width) / STEP;
  for (const [a, b, v] of sounds) {
    const first = Math.floor(bar(a));
    const end = Math.min(out.length, Math.max(first + 1, Math.floor(bar(b))));
    for (let i = Math.max(0, first); i < end; i++) if (v > out[i]) out[i] = v;
  }
  return out;
}

/** A waveform across its track, `span` ms from `from`. The bars keep one width; the room decides how many there are
 *  (Jakub, 23 Dec: "Instead of squishing the waveform decrease it's accuracy"). */
export function WaveBars({ sounds, from, span, className = "", live, faded, children }: {
  /** Read again each time the room changes. */
  sounds: () => Iterable<Sound>; from: number; span: number; className?: string; live?: boolean; faded?: boolean;
  /** Drawn over the bars, such as a playhead. */
  children?: ReactNode;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current!;
    const look = () => setWidth(el.clientWidth);
    look();
    if (typeof ResizeObserver === "undefined") return;
    const size = new ResizeObserver(look);
    size.observe(el);
    return () => size.disconnect();
  }, []);
  return (
    <span ref={box} className={`rec-wave ${className}`} data-live={live || undefined} data-faded={faded || undefined}>
      {barsOf(sounds(), from, span, width).map((v, i) => <span key={i} style={{ height: `${2 + drawn(v) * 30}px` }} />)}
      {children}
    </span>
  );
}
