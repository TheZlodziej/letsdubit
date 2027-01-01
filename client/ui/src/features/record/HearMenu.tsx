// What you hear in Record (DUB-207): a cog that opens a slider for each sound. Jakub, 1 Jan: "a little cog that opens the
// menu of what we hear and we should have sliders for everything instead of the slider for volume".
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../../components/Icon";
import { Slider } from "../../components/Slider";
import { UseDefault } from "../../components/UseDefault";
import { t } from "../../language";
import { percent } from "./TakeStatus";
import type { Recorder } from "./useRecord";

/** The speaker beside a slider, as loud as it says. */
const speaker = (at: number): IconName => (at === 0 ? "mute" : at <= 0.5 ? "volume-low" : "volume");

export function HearSliders({ hear }: Pick<Recorder, "hear">) {
  return hear.map(({ name, level: { at, first, set, toggle } }) => {
    const mute = at === 0 ? t("player.unmute") : t("player.mute");
    return (
      <div key={name} role="group" aria-label={name} className="hear-level">
        <span className="hear-name"><span>{name}</span><span className="mono">{percent(at)}</span></span>
        <button type="button" className="rec-mute" aria-label={mute} title={mute} onClick={toggle}><Icon name={speaker(at)} /></button>
        <Slider aria-label={name} min={0} max={1} step={0.05} value={at} aria-valuetext={percent(at)} onChange={(e) => set(Number(e.target.value))} />
        <UseDefault disabled={at === first} onClick={() => set(first)} />
      </div>
    );
  });
}

export function HearMenu({ hear, busy }: Pick<Recorder, "hear" | "busy">) {
  const button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; bottom: number; maxHeight: number } | null>(null);
  const open = at != null;
  const show = () => {
    const r = button.current!.getBoundingClientRect();
    // Above the button, inside the window.
    setAt({ left: Math.max(4, Math.min(r.left, innerWidth - 304)), bottom: innerHeight - r.top + 8, maxHeight: r.top - 12 });
  };
  const close = () => { setAt(null); button.current?.focus(); };
  useLayoutEffect(() => { if (open) menu.current?.querySelector("input")?.focus(); }, [open]);
  // A recording begins: Escape is its Stop again.
  useEffect(() => { if (busy) setAt(null); }, [busy]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setAt(null); };
    // It stands where its button was: a new window size moves the button.
    const moved = () => setAt(null);
    // Wherever the focus is: Space blurs the slider as it starts Preview.
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
    addEventListener("keydown", escape, true);
    addEventListener("pointerdown", away, true);
    addEventListener("resize", moved);
    return () => { removeEventListener("keydown", escape, true); removeEventListener("pointerdown", away, true); removeEventListener("resize", moved); };
  }, [open]);
  return (
    <>
      <button ref={button} type="button" className="rec-mute" aria-label={t("record.what_you_hear")} title={t("record.what_you_hear")} aria-haspopup="dialog" aria-expanded={open} onClick={() => (open ? close() : show())}>
        <Icon name="settings" /></button>
      {at && (
        <div ref={menu} role="dialog" data-hear aria-label={t("record.what_you_hear")} className="menu hear-menu" style={at}>
          <HearSliders hear={hear} />
        </div>
      )}
    </>
  );
}
