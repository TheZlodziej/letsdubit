import { Icon } from "./Icon";
import type { useVolume } from "./useVolume";

/** Mute and the volume slider in a video's bar. */
export function VolumeControl({ volume, setVolume, muted, setMuted }: ReturnType<typeof useVolume>) {
  return (
    <>
      <button type="button" className="tp" aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"} aria-pressed={muted} onClick={() => setMuted((m) => !m)}
        style={{ color: muted ? "#FF8A93" : undefined }}><Icon name={muted ? "mute" : "volume"} /></button>
      <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(e) => setVolume(Number(e.target.value))} style={{ flex: "0 1 96px", minWidth: 40 }} />
      <span className="mono" data-volume style={{ width: 36, textAlign: "right", color: "#C9CED6" }}>{muted ? 0 : Math.round(volume * 100)}%</span>
    </>
  );
}
