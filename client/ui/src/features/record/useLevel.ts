import { useState } from "react";
import { store, stored } from "../../components/stored";

/** How loud something plays, 0 to 1, with a speaker that mutes it. */
export interface Level { at: number; /** Its default. */ first: number; set: (at: number) => void; toggle: () => void }

const inside = (at: number) => Math.max(0, Math.min(1, at));

/** `first` until it's changed; remembered on this computer. */
export function useLevel(first: number, key: string): Level {
  const [at, setAt] = useState(() => { const v = Number(stored(key) ?? first); return Number.isFinite(v) ? inside(v) : first; });
  // What the speaker brings back (Jakub, 31 Dec: "clicking on the speaker icon should mute/unmute it").
  const usual = first || 1;
  const [before, setBefore] = useState(usual);
  // Back at its default it isn't kept, so it follows a new one.
  const keep = (v: number) => { setAt(v); if (v === first) store(key, null); else store(key, String(v)); };
  return {
    at, first,
    set: (v) => { setBefore(usual); keep(inside(v)); },
    toggle: () => { if (at > 0) { setBefore(at); keep(0); } else keep(before); },
  };
}

/** An iPhone plays every sound at full loudness and can only mute it. */
export function onlyMutes(): boolean {
  const a = new Audio();
  a.volume = 0.5;
  return a.volume !== 0.5;
}
