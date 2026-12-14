import { useRef, useState } from "react";
import type { Character, Line, Script } from "../../ports";
import { clock } from "./script";

const LABEL = 140;
const PAD = 12;

type Drag = { id: string; mode: "move" | "in" | "out"; x: number; line: Line; moved: boolean };

/**
 * One track per character (and Unassigned), a block per line, and the playhead.
 * Click empty space to move the playhead; click a block to pick it; drag a block
 * to move it, or its edges to change In and Out.
 */
export function Timeline({ script, lengthMs, timeMs, selected, onSeek, onSelect, onMove, onIn, onOut }: {
  script: Script; lengthMs: number; timeMs: number; selected: string | null;
  onSeek: (ms: number) => void; onSelect: (l: Line) => void;
  onMove: (id: string, startMs: number) => void; onIn: (id: string, ms: number) => void; onOut: (id: string, ms: number) => void;
}) {
  const [zoom, setZoom] = useState(40);
  const drag = useRef<Drag | null>(null);
  const pps = zoom; // pixels per second
  const width = Math.max(1, (lengthMs / 1000) * pps);
  const x = (ms: number) => (ms / 1000) * pps;
  const msAt = (e: React.PointerEvent | React.MouseEvent, el: Element) => {
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(lengthMs, ((e.clientX - r.left) / pps) * 1000));
  };
  const step = lengthMs / 1000 > 0 ? [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * pps >= 70) ?? 600 : 1;
  const ticks: number[] = [];
  for (let s = 0; s * 1000 <= lengthMs; s += step) ticks.push(s);

  const lanes: { id: string | null; name: string; colour: string }[] = [
    ...script.characters.map((c: Character) => ({ id: c.id, name: c.name, colour: c.colour })),
    { id: null, name: "Unassigned", colour: "var(--ink-grey)" },
  ];

  const down = (e: React.PointerEvent<HTMLButtonElement>, l: Line) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const at = e.clientX - r.left;
    const edge = Math.min(6, r.width / 3);
    const mode = at <= edge ? "in" : at >= r.width - edge ? "out" : "move";
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { id: l.id, mode, x: e.clientX, line: l, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 3) return;
    d.moved = true;
    const dms = (dx / pps) * 1000;
    if (d.mode === "move") onMove(d.id, d.line.startMs + dms);
    else if (d.mode === "in") onIn(d.id, d.line.startMs + dms);
    else onOut(d.id, d.line.endMs + dms);
  };
  const up = (l: Line) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) onSelect(l);
  };

  return (
    <section aria-label="Timeline" className="timeline">
      <div className="tl-bar">
        <span style={{ fontWeight: 500 }}>Timeline</span>
        <span style={{ flex: 1 }} />
        <label className="lbl" htmlFor="tl-zoom">Zoom</label>
        <input id="tl-zoom" type="range" min={4} max={200} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} style={{ width: 120 }} />
      </div>
      <div className="tl-scroll" tabIndex={0} aria-label="Timeline tracks">
        <div style={{ position: "relative", width: LABEL + width + PAD, paddingBottom: 6 }}>
          <div className="tl-ruler" aria-hidden="true">
            <span className="tl-label" />
            <div className="mono" data-ruler style={{ position: "relative", width, cursor: "pointer" }} onClick={(e) => onSeek(msAt(e, e.currentTarget))}>
              {ticks.map((s) => <span key={s} className="tl-tick" style={{ left: x(s * 1000) }}>{clock(s * 1000).replace(/\.0$/, "")}</span>)}
            </div>
          </div>
          {lanes.map((lane) => (
            <div key={lane.id ?? "none"} className="tl-lane" data-lane={lane.name}>
              <span className="tl-label" style={{ boxShadow: `inset 3px 0 0 ${lane.colour}`, color: lane.colour }}>{lane.name}</span>
              <div style={{ position: "relative", width, height: 24 }} onClick={(e) => onSeek(msAt(e, e.currentTarget))}>
                {script.lines.filter((l) => l.character === lane.id).map((l) => (
                  <button key={l.id} type="button" className="tl-block" aria-pressed={l.id === selected}
                    aria-label={`Line at ${clock(l.startMs)}${l.text ? `: ${l.text}` : ""}`}
                    style={{ left: x(l.startMs), width: Math.max(4, x(l.endMs - l.startMs)), ["--c" as string]: lane.colour }}
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => down(e, l)} onPointerMove={move} onPointerUp={() => up(l)}>
                    {l.text}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <span aria-hidden="true" data-playhead className="tl-head" style={{ left: LABEL + x(timeMs) }} />
        </div>
      </div>
    </section>
  );
}
