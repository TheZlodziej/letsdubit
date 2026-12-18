// H5 Session (DUB-12): everyone's progress while recording; the host records their own characters from here.
import type { LobbyView, Script } from "../../ports";
import { Icon } from "../../components/Icon";

const COLS = { gridTemplateColumns: "56px minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 1fr)" };

interface Props {
  view: LobbyView;
  script: Script | null;
  hostName: string;
  /** Opens Record for the host's own characters. */
  onRecord: () => void;
  /** Opens Export (DUB-13). */
  onEnd?: () => void;
}

export function SessionScreen({ view, script, hostName, onRecord, onEnd }: Props) {
  const rows = (script?.characters ?? []).map((c) => {
    const cast = view.cast?.find((x) => x.id === c.id);
    const part = cast?.part ?? { kind: "nobody" as const };
    const of = script!.lines.filter((l) => l.character === c.id).length;
    const kept = Math.min(cast?.kept ?? 0, of);
    const away = part.kind === "player" && !view.players.find((p) => p.name === part.name)?.connected;
    const who = part.kind === "host" ? `${hostName} (you)` : part.kind === "player" ? part.name : part.kind === "original" ? "Original voice" : "Nobody";
    const status = part.kind === "original" ? "Original voice" : kept >= of ? "Done" : away ? "Away" : "Recording";
    return { c, part, of, kept, who, status };
  });
  const total = rows.filter((r) => r.part.kind !== "original").reduce((n, r) => [n[0] + r.kept, n[1] + r.of], [0, 0]);
  return (
    <>
      <main className="main" style={{ padding: 0 }}>
        <div className="phd"><span>Progress</span><span className="lbl mono">{total[0]} / {total[1]}</span></div>
        <div role="table" aria-label="Progress">
          <div role="row" className="th" style={COLS}>
            <span role="columnheader" className="c-mid">Colour</span><span role="columnheader">Character</span><span role="columnheader">Player</span>
            <span role="columnheader" className="c-num">Kept</span><span role="columnheader" className="c-mid">Status</span>
          </div>
          {rows.map(({ c, part, of, kept, who, status }) => (
            <div key={c.id} role="row" aria-label={c.name} className="tr" style={COLS}>
              <span role="cell" className="c-mid"><span style={{ display: "inline-block", width: 14, height: 14, background: c.colour }} aria-hidden="true" /></span>
              <span role="cell" style={{ fontWeight: 500, color: "var(--text)" }}>{c.name}</span>
              <span role="cell">{who}</span>
              <span role="cell" className="c-num" style={{ display: "flex", alignItems: "center", gap: 8, paddingRight: 24, justifySelf: "stretch" }}>
                {part.kind !== "original" && <>
                  <progress max={of} value={kept} aria-label={`${c.name} lines kept`} style={{ flex: 1 }} />
                  <span className="mono lbl" style={{ flexShrink: 0, whiteSpace: "nowrap" }}>{kept} / {of}</span>
                </>}
              </span>
              <span role="cell" className="lbl c-mid" style={status === "Done" ? { color: "var(--ok)" } : status === "Away" ? { color: "var(--warn)" } : undefined}>{status}</span>
            </div>
          ))}
        </div>
      </main>
      <footer className="footer">
        <div role="status" className="footer-status"><span className="mono">{total[0]} / {total[1]}</span>&nbsp;<span className="lbl">kept</span></div>
        {/* One button for all the host's characters (Jakub, 18 Dec 01:01). */}
        {rows.some((r) => r.part.kind === "host") && <button type="button" className="btn" onClick={onRecord}><Icon name="mic" size={14} />Record your lines</button>}
        <button type="button" className="btn pri" disabled={!onEnd} onClick={onEnd}>End recording</button>
      </footer>
    </>
  );
}
