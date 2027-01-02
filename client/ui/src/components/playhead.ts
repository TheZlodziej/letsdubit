import { useSyncExternalStore } from "react";

/**
 * Where the video is, in ms. It moves every frame while the video plays, so it isn't a screen's state: that would
 * draw the whole screen again 60 times a second. Only what `usePlayhead` reads from it is drawn again.
 */
export interface Playhead {
  readonly ms: number;
  /** Counts the times it was put somewhere, not moved by the video playing or looping (B31). */
  readonly jumps: number;
  move: (ms: number) => void;
  /** Puts it somewhere: a click, a picked line. */
  jump: (ms: number) => void;
  /** Calls `heard` each time it moves; gives back how to stop. */
  subscribe: (heard: () => void) => () => void;
}

export function createPlayhead(): Playhead {
  let ms = 0, jumps = 0;
  const hearing = new Set<() => void>();
  const move = (to: number) => {
    if (to === ms) return;
    ms = to;
    hearing.forEach((heard) => heard());
  };
  return {
    get ms() { return ms; },
    get jumps() { return jumps; },
    move,
    jump: (to) => { jumps++; move(to); },
    subscribe: (heard) => {
      hearing.add(heard);
      return () => { hearing.delete(heard); };
    },
  };
}

/** What `read` makes of the playhead; draws again only when that changes. */
export function usePlayhead<T extends string | number | boolean | null>(playhead: Playhead, read: (ms: number) => T): T {
  return useSyncExternalStore(playhead.subscribe, () => read(playhead.ms));
}
