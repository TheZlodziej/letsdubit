// What Preview plays (DUB-202): five modes in a list, and Preview with the list beside it.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../../components/Icon";
import { Slider } from "../../components/Slider";
import { t } from "../../language";
import { canHear, MODES, type Mode } from "./hearing";
import { percent } from "./TakeStatus";
import type { Level } from "./useLevel";
import type { Recorder } from "./useRecord";

const names: Record<Mode, string> = { dubbed: "record.dubbed_video", original: "record.original_video", mine: "record.my_voice", voice: "record.original_voice", both: "record.both_voices" };
const about: Record<Mode, string> = { dubbed: "record.dubbed_video_about", original: "record.original_video_about", mine: "record.my_voice_about", voice: "record.original_voice_about", both: "record.both_voices_about" };

type Hearing = Pick<Recorder, "mode" | "setMode" | "has" | "originalVoice" | "who">;

/** The speaker beside a volume slider, as loud as it says. */
const volumeIcon = (volume: number): IconName => (volume === 0 ? "mute" : volume <= 0.5 ? "volume-low" : "volume");

export function MuteButton({ level: { at, toggle }, size }: { level: Level; size?: number }) {
  const name = at === 0 ? t("player.unmute") : t("player.mute");
  return <button type="button" className="rec-mute" aria-label={name} title={name} onClick={toggle}><Icon name={volumeIcon(at)} size={size} /></button>;
}

/** The modes, and how loud the character you replace is in Both voices and while recording (DUB-207). */
export function HearModes({ record: { mode, setMode, has, originalVoice, who }, onPick }: { record: Hearing; onPick?: () => void }) {
  const name = t("record.voice_of", { name: who?.name ?? "" });
  return (
    <>
      {(Object.keys(MODES) as Mode[]).map((m) => (
        <button key={m} type="button" role="menuitemradio" aria-checked={m === mode} aria-label={t(names[m])} aria-description={t(about[m])} className="mi hear-mode" disabled={!canHear(m, has)}
          onClick={() => { setMode(m); onPick?.(); }}>
          <span className="note-icon"><Icon name={MODES[m].icon} size={22} /></span>
          <span className="hear-text"><span>{t(names[m])}</span><span className="hear-about">{t(about[m])}</span></span>
          {m === mode && <Icon name="check" />}
        </button>
      ))}
      {has.voice && has.without && (
        <div role="group" aria-label={name} className="hear-level">
          <span className="hear-level-name"><span>{name}</span><span className="mono">{percent(originalVoice.at)}</span></span>
          <span className="hear-about">{t("record.voice_of_about")}</span>
          <MuteButton level={originalVoice} />
          <Slider aria-label={name} min={0} max={1} step={0.05} value={originalVoice.at} aria-valuetext={percent(originalVoice.at)} onChange={(e) => originalVoice.set(Number(e.target.value))} />
        </div>
      )}
    </>
  );
}

export function PreviewButton({ record, disabled }: { record: Hearing & Pick<Recorder, "preview">; disabled: boolean }) {
  const [at, setAt] = useState<{ right: number; bottom: number; maxHeight: number } | null>(null);
  const box = useRef<HTMLSpanElement>(null), menu = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const open = at != null && !disabled;
  const close = () => { setAt(null); button.current?.focus(); };
  const show = () => {
    const r = box.current!.getBoundingClientRect();
    // Above the button, inside the window.
    setAt({ right: Math.max(4, Math.min(innerWidth - r.right, innerWidth - 344)), bottom: innerHeight - r.top + 8, maxHeight: r.top - 12 });
  };
  useEffect(() => { if (disabled) setAt(null); }, [disabled]);
  useLayoutEffect(() => { if (open) menu.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!menu.current?.contains(e.target as Node) && !box.current?.contains(e.target as Node)) setAt(null); };
    // It stands where its button was: a new window size moves the button.
    const moved = () => setAt(null);
    addEventListener("pointerdown", away, true);
    addEventListener("resize", moved);
    return () => { removeEventListener("pointerdown", away, true); removeEventListener("resize", moved); };
  }, [open]);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "Tab") close();
    // Up and down go through the modes and the slider; left and right move the slider.
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const all = [...menu.current!.querySelectorAll<HTMLElement>("button:not(:disabled), input")];
      all[(all.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <span ref={box} className="hear">
      <button type="button" className="btn" title={t("record.preview")} onClick={record.preview} disabled={disabled}>
        <Icon name="play" /><span className="btn-t">{t("record.preview")}</span><span className="kbd">{t("record.space")}</span></button>
      <button ref={button} type="button" className="btn hear-now" aria-label={`${t("record.what_you_hear")}: ${t(names[record.mode])}`} title={t(names[record.mode])} aria-haspopup="menu" aria-expanded={open} disabled={disabled}
        onClick={() => (open ? close() : show())}>
        <Icon name={MODES[record.mode].icon} /><span className="hear-name">{t(names[record.mode])}</span><Icon name="down" /></button>
      {open && <div ref={menu} role="menu" aria-label={t("record.what_you_hear")} className="menu hear-menu" style={at} onKeyDown={keys}><HearModes record={record} onPick={close} /></div>}
    </span>
  );
}
