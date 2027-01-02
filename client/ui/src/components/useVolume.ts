import { useState } from "react";
import { store, stored } from "./stored";

const VOLUME = "letsdubit.editor.volume";

/** How loud the app's videos play, 0 to 1: remembered on this computer, the same in the editor and the player. */
export function useVolume() {
  const [volume, setNow] = useState(() => { const v = Number(stored(VOLUME) ?? 1); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; });
  const [muted, setMuted] = useState(false);
  const setVolume = (v: number) => { setNow(v); setMuted(false); store(VOLUME, String(v)); };
  return { volume, setVolume, muted, setMuted };
}
