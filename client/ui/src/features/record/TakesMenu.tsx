// A line's takes (DUB-93): the current one, then the previous ones to hear and go back to.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PreviousTake } from "../../ports";
import { Icon } from "../../components/Icon";
import { WaveBars, type Sound } from "./WaveBars";
import { t } from "../../language";

interface Props {
  /** null when the line has no take, or Retake took it away. */
  current: PreviousTake | null;
  /** Newest first. With none, the button is off. */
  previous: PreviousTake[];
  /** The take in Preview, and how far across the line it is, 0 to 1. */
  playing: { number: number; at: number } | null;
  disabled: boolean;
  /** What the waveforms show: the line's cue, `span` ms from `from`. */
  from: number;
  span: number;
  /** A take's sound where it plays. */
  waveform: (take: PreviousTake) => Promise<() => Iterable<Sound>>;
  onPreview: (take: PreviousTake) => void;
  onStop: () => void;
  onUse: (number: number) => void;
}

export function TakesMenu({ current, previous, playing, disabled: off, from, span, waveform, onPreview, onStop, onUse }: Props) {
  const disabled = off || previous.length === 0;
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ right: number; bottom: number; maxHeight: number } | null>(null);
  const open = at != null && !disabled;

  const show = () => {
    const r = button.current!.getBoundingClientRect();
    // Above the button, inside the window.
    setAt({ right: Math.max(4, Math.min(innerWidth - r.right, innerWidth - 364)), bottom: innerHeight - r.top + 8, maxHeight: r.top - 12 });
  };
  const close = () => { setAt(null); button.current?.focus(); };

  useEffect(() => { if (disabled) setAt(null); }, [disabled]);
  useLayoutEffect(() => { if (open) menu.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setAt(null);
    };
    // It stands where its button was: a new window size or a scroll moves the button.
    const moved = () => setAt(null);
    addEventListener("pointerdown", away, true);
    addEventListener("wheel", away, true);
    addEventListener("resize", moved);
    return () => {
      removeEventListener("pointerdown", away, true);
      removeEventListener("wheel", away, true);
      removeEventListener("resize", moved);
    };
  }, [open]);

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      close();
    } else if (e.key === " " && playing) {
      // Wherever the focus is, and the button there isn't pressed as Space comes up.
      menu.current!.focus();
      if (!e.repeat) onStop();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const rows = [...menu.current!.querySelectorAll<HTMLButtonElement>(".take-use")];
      const i = rows.findIndex((r) => r.parentElement!.contains(document.activeElement));
      rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))].focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const row = (take: PreviousTake, isCurrent: boolean) => (
    <TakeRow key={take.number} take={take} current={isCurrent} at={playing?.number === take.number ? playing.at : null}
      from={from} span={span} waveform={waveform} onPreview={() => onPreview(take)} onStop={onStop}
      onUse={() => { close(); if (!isCurrent) onUse(take.number); }} />
  );
  return (
    <>
      <button ref={button} type="button" className="fld takes-btn" aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => (open ? close() : show())}>
        <span>{t("record.takes")}</span><Icon name="down" />
      </button>
      {open && (
        <div ref={menu} role="dialog" aria-label={t("record.takes")} tabIndex={-1} className="menu takes" style={at} onKeyDown={keys}>
          {current && row(current, true)}
          <h3 className="takes-h">{t("record.previous_takes")}</h3>
          {previous.map((t) => row(t, false))}
        </div>
      )}
    </>
  );
}

export function TakeRow({ take, current, at, from, span, waveform, onPreview, onStop, onUse }: {
  take: PreviousTake;
  current: boolean;
  /** How far its Preview is; null when it isn't playing. */
  at: number | null;
  from: number;
  span: number;
  waveform: Props["waveform"];
  onPreview: () => void;
  onStop: () => void;
  onUse: () => void;
}) {
  const [sounds, setSounds] = useState<() => Iterable<Sound>>(() => () => []);
  // Read when the menu opens: a take's sound doesn't change while it's open.
  useEffect(() => {
    let live = true;
    waveform(take).then((s) => live && setSounds(() => s), () => {});
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const playing = at != null;
  return (
    <div className="take" data-current={current || undefined} data-playing={playing || undefined}>
      <button type="button" className="tp" aria-label={playing ? t("common.stop") : t("record.preview_n", { n: take.number })} title={playing ? t("common.stop") : t("record.preview")} onClick={playing ? onStop : onPreview}>
        <Icon name={playing ? "stop" : "play"} />
      </button>
      <button type="button" className="take-use" aria-label={current ? t("record.current_take") : t("record.use_n", { n: take.number })} title={current ? undefined : t("record.use")} onClick={onUse}>
        <WaveBars className="take-wave" sounds={sounds} from={from} span={span}>
          {playing && <i className="take-head" style={{ left: `${at * 100}%` }} />}
        </WaveBars>
        {current && <span className="pill">{t("record.current")}</span>}
      </button>
    </div>
  );
}
