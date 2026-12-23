// A line's takes (DUB-93): the current one, then the previous ones to hear and go back to.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PreviousTake } from "../../ports";
import { Icon } from "../../components/Icon";
import { barHeight } from "./bars";

/** Bars that fit the 360 px menu; the current take's row is shorter: it says Current. A narrower window shows fewer
 *  bars, not thinner ones (Jakub, 23 Dec: "less pistils but the same width"). */
const BARS = { current: 56, previous: 74 };
/** A 3 px bar and the 1 px after it, as in app.css. */
const PITCH = 4;

interface Props {
  /** null until the line has a take. */
  current: PreviousTake | null;
  /** Newest first. With none, the button is off. */
  previous: PreviousTake[];
  /** The take in Preview, and how far across the line it is, 0 to 1. */
  playing: { number: number; at: number } | null;
  disabled: boolean;
  /** A take's waveform across the line, as this many bars of 0 to 1. */
  waveform: (take: PreviousTake, bars: number) => Promise<number[]>;
  onPreview: (take: PreviousTake) => void;
  onStop: () => void;
  onUse: (number: number) => void;
}

export function TakesMenu({ current, previous, playing, disabled: off, waveform, onPreview, onStop, onUse }: Props) {
  const disabled = off || !current || previous.length === 0;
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
      if (playing) onStop(); else close();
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
      waveform={waveform} onPreview={() => onPreview(take)} onStop={onStop}
      onUse={() => { close(); if (!isCurrent) onUse(take.number); }} />
  );
  return (
    <>
      <button ref={button} type="button" className="fld takes-btn" aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => (open ? close() : show())}>
        <span>Takes</span><Icon name="down" />
      </button>
      {open && (
        <div ref={menu} role="dialog" aria-label="Takes" tabIndex={-1} className="menu takes" style={at} onKeyDown={keys}>
          {row(current!, true)}
          <h3 className="takes-h">Previous takes</h3>
          {previous.map((t) => row(t, false))}
        </div>
      )}
    </>
  );
}

function TakeRow({ take, current, at, waveform, onPreview, onStop, onUse }: {
  take: PreviousTake;
  current: boolean;
  /** How far its Preview is; null when it isn't playing. */
  at: number | null;
  waveform: Props["waveform"];
  onPreview: () => void;
  onStop: () => void;
  onUse: () => void;
}) {
  const wave = useRef<HTMLSpanElement>(null);
  const [bars, setBars] = useState<number[]>([]);
  // Read when the menu opens: a take's sound doesn't change while it's open.
  useLayoutEffect(() => {
    let live = true;
    const count = Math.floor((wave.current!.clientWidth + 1) / PITCH) || (current ? BARS.current : BARS.previous);
    setBars(new Array(count).fill(0));
    waveform(take, count).then((b) => live && setBars(b), () => {});
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const playing = at != null;
  return (
    <div className="take" data-current={current || undefined} data-playing={playing || undefined}>
      <button type="button" className="tp" aria-label={playing ? "Stop" : `Preview take ${take.number}`} title={playing ? "Stop" : "Preview"} onClick={playing ? onStop : onPreview}>
        <Icon name={playing ? "stop" : "play"} />
      </button>
      <button type="button" className="take-use" aria-label={current ? "Current take" : `Use take ${take.number}`} title={current ? undefined : "Use this take"} onClick={onUse}>
        <span ref={wave} className="rec-wave take-wave">
          {bars.map((b, i) => <span key={i} style={{ height: barHeight(b) }} />)}
          {playing && <i className="take-head" style={{ left: `${at * 100}%` }} />}
        </span>
        {current && <span className="take-current">Current</span>}
      </button>
    </div>
  );
}
