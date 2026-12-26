import { Icon } from "./Icon";
import { Slider } from "./Slider";
import type { useVolume } from "./useVolume";
import { t } from "../language";

/** Mute and the volume slider in a video's bar. */
export function VolumeControl({ volume, setVolume, muted, setMuted }: ReturnType<typeof useVolume>) {
  return (
    <>
      <button type="button" className="tp" aria-label={muted ? t("player.unmute") : t("player.mute")} title={muted ? t("player.unmute") : t("player.mute")} aria-pressed={muted} onClick={() => setMuted((m) => !m)}><Icon name={muted ? "mute" : "volume"} /></button>
      <Slider data-volume aria-label={t("player.volume")} min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(e) => setVolume(Number(e.target.value))} style={{ flex: "0 1 88px", minWidth: 40 }} />
      <span className="mono" data-volume style={{ width: 36, fontSize: 12, textAlign: "right" }}>{muted ? 0 : Math.round(volume * 100)}%</span>
    </>
  );
}
