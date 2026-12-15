import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import type { Project } from "../../ports";
import { ClipTime } from "./ClipTime";
import { length } from "./format";
import { joined } from "../editor/cuts";

const MIN = 1000;
const NEW_PART_MS = 10_000;

/**
 * Parts of the video to keep (DUB-17): From and To of each, in the whole video's
 * time. Keep makes a new playback copy of them, one after another.
 */
export function ClipDialog({ project, onKeep, onClose }: {
  project: Project; onKeep: (parts: [number, number][]) => Promise<void>; onClose: () => void;
}) {
  const source = project.clip?.sourceMs ?? project.lengthMs ?? 0;
  const [parts, setParts] = useState<[number, number][]>(project.clip?.parts ?? [[0, source]]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  const set = (i: number, at: 0 | 1, ms: number) => setParts((p) => p.map((x, j) => (j === i ? (at ? [x[0], ms] : [ms, x[1]]) : x)));
  const last = parts[parts.length - 1];
  const room = last ? last[1] + MIN <= source : true;
  const add = () => setParts((p) => {
    const from = last ? last[1] : 0;
    return [...p, [from, Math.min(source, from + NEW_PART_MS)]];
  });
  // Parts that overlap or touch are kept as one (as the desktop joins them).
  const plays = joined(parts.map(([a, b]) => [a, b] as [number, number])).reduce((t, [a, b]) => t + (b - a), 0);
  const order = parts.map((p, i) => ({ p, i })).sort((x, y) => x.p[0] - y.p[0]);
  const overlap = order.slice(1).find(({ p }, k) => p[0] < order[k].p[1]);
  const overlapNote = overlap ? `Parts ${Math.min(order[order.indexOf(overlap) - 1].i, overlap.i) + 1} and ${Math.max(order[order.indexOf(overlap) - 1].i, overlap.i) + 1} overlap, so they're kept as one.` : "";
  const keep = async () => {
    setBusy(true);
    setError("");
    try { await onKeep([...parts].sort((a, b) => a[0] - b[0])); } catch (e) { setError(String(e)); setBusy(false); }
  };
  return (
    <div className="overlay">
      <div role="dialog" aria-modal="true" aria-labelledby="clip-h" className="dialog" style={{ width: "min(460px, calc(100vw - 32px))" }}>
        <h2 id="clip-h" className="dialog-h">Parts of the video to keep</h2>
        <p className="dialog-p">They play one after another. The lines move with the video; lines in parts you leave out are removed.</p>
        <div className="clip-parts">
          <div className="clip-part th"><span>Part</span><span>From</span><span>To</span><span /></div>
          {parts.map(([a, b], i) => (
            <div key={i} className="clip-part" data-part={i + 1}>
              <span className="mono lbl">{i + 1}</span>
              <ClipTime id={`clip-from-${i}`} label={`Part ${i + 1} from`} value={a} empty={0} min={0} max={Math.max(0, b - MIN)} onChange={(ms) => set(i, 0, ms ?? 0)} />
              <ClipTime id={`clip-to-${i}`} label={`Part ${i + 1} to`} value={b} empty={source} min={Math.min(source, a + MIN)} max={source} onChange={(ms) => set(i, 1, ms ?? source)} />
              <button type="button" className="tp" aria-label={`Remove part ${i + 1}`} title="Leave this part out" disabled={parts.length < 2}
                onClick={() => setParts((p) => p.filter((_, j) => j !== i))}><Icon name="close" size={14} /></button>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0 20px" }}>
          <button type="button" className="tb" disabled={!room} onClick={add}><Icon name="plus" />Add part</button>
          <span style={{ flex: 1 }} />
          <span className="lbl" data-plays>Plays for <span className="mono">{length(plays)}</span> of <span className="mono">{length(source)}</span></span>
        </div>
        {overlapNote && <span className="lbl" data-overlap style={{ display: "block", margin: "-8px 0 16px", color: "var(--warn)" }}>{overlapNote}</span>}
        {error && <span role="alert" className="err" style={{ margin: "-8px 0 16px" }}>{error}</span>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn pri" disabled={busy} onClick={() => void keep()}>Keep these parts</button>
        </div>
      </div>
    </div>
  );
}
