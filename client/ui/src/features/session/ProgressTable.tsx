// Everyone's progress while recording: the same table for the host and the players (DUB-12, DUB-38).
export interface ProgressRow {
  name: string;
  colour: string;
  /** "Ola", "Ola (you)", "Original voice" or "Nobody". */
  who: string;
  /** Keeps the original voice: nothing to record. */
  original: boolean;
  away: boolean;
  kept: number;
  of: number;
}

const COLS = { gridTemplateColumns: "56px minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 1fr)" };

/** Lines kept, and how many there are to record, in all. */
export const progressTotal = (rows: ProgressRow[]): [number, number] =>
  rows.filter((r) => !r.original).reduce<[number, number]>((n, r) => [n[0] + r.kept, n[1] + r.of], [0, 0]);

export function ProgressTable({ rows }: { rows: ProgressRow[] }) {
  const total = progressTotal(rows);
  return (
    <main className="main" style={{ padding: 0 }}>
      <div className="phd"><span>Progress</span><span className="lbl mono">{total[0]} / {total[1]}</span></div>
      <div role="table" aria-label="Progress">
        <div role="row" className="th" style={COLS}>
          <span role="columnheader" className="c-mid">Colour</span><span role="columnheader">Character</span><span role="columnheader">Player</span>
          <span role="columnheader" className="c-num">Kept</span><span role="columnheader" className="c-mid">Status</span>
        </div>
        {rows.map(({ name, colour, who, original, away, kept, of }, i) => {
          const status = original ? "Original voice" : kept >= of ? "Done" : away ? "Away" : "Recording";
          return (
            <div key={name + i} role="row" aria-label={name} className="tr" style={COLS}>
              <span role="cell" className="c-mid"><span style={{ display: "inline-block", width: 14, height: 14, background: colour }} aria-hidden="true" /></span>
              <span role="cell" style={{ fontWeight: 500, color: "var(--text)" }}>{name}</span>
              <span role="cell">{who}</span>
              <span role="cell" className="c-num" style={{ display: "flex", alignItems: "center", gap: 8, paddingRight: 24, justifySelf: "stretch" }}>
                {!original && <>
                  <progress max={of} value={kept} aria-label={`${name} lines kept`} style={{ flex: 1 }} />
                  <span className="mono lbl" style={{ flexShrink: 0, whiteSpace: "nowrap" }}>{kept} / {of}</span>
                </>}
              </span>
              <span role="cell" className="lbl c-mid" style={status === "Done" ? { color: "var(--ok)" } : status === "Away" ? { color: "var(--warn)" } : undefined}>{status}</span>
            </div>
          );
        })}
      </div>
    </main>
  );
}

/** "3 / 10 kept", in the footer. */
export function ProgressKept({ rows }: { rows: ProgressRow[] }) {
  const total = progressTotal(rows);
  return <><span className="mono">{total[0]} / {total[1]}</span>&nbsp;<span className="lbl">kept</span></>;
}
