import { ColourSquare } from "../../components/Colour";
import { Status, type StatusName } from "../../components/Status";

// Everyone's progress while recording: the same table for the host and the players (DUB-12, DUB-38).
interface ProgressRow {
  name: string;
  colour: string;
  /** "Ola", "Ola (you)" or "Original voice". */
  who: string;
  /** Keeps the original voice: nothing to record. */
  original: boolean;
  away: boolean;
  kept: number;
  of: number;
}

const COLS = { gridTemplateColumns: "48px minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1.6fr) 144px" };

/** Lines kept, and how many there are to record, in all. */
export const progressTotal = (rows: ProgressRow[]): [number, number] =>
  rows.filter((r) => !r.original).reduce<[number, number]>((n, r) => [n[0] + r.kept, n[1] + r.of], [0, 0]);

export function ProgressTable({ rows }: { rows: ProgressRow[] }) {
  return (
    <main className="main">
      <div className="head"><h1 className="h1">Progress</h1></div>
      <div className="scroll">
        <div role="table" aria-label="Progress" className="card table progress-table">
          <div role="row" className="th" style={COLS}>
            <span role="columnheader" className="c-mid">Colour</span><span role="columnheader">Character</span><span role="columnheader">Player</span>
            <span role="columnheader">Kept</span><span role="columnheader" className="c-mid">Status</span>
          </div>
          {rows.map(({ name, colour, who, original, away, kept, of }, i) => {
            const status: StatusName = original ? "original" : kept >= of ? "done" : away ? "disconnected" : "recording";
            return (
              <div key={name + i} role="row" aria-label={name} className="tr" style={COLS}>
                <span role="cell" className="c-mid"><ColourSquare colour={colour} /></span>
                <span role="cell" className="b cut">{name}</span>
                <span role="cell" className="cut">{who}</span>
                <span role="cell" className="bar-row">
                  {!original && <>
                    <progress max={of} value={kept} data-state={status === "done" ? "done" : undefined} aria-label={`${name} lines kept`} />
                    <span className="kept">{kept} / {of}</span>
                  </>}
                </span>
                <span role="cell" className="c-mid"><Status is={status} /></span>
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}

/** "3 / 10 kept", first in the status bar. */
export function ProgressKept({ rows }: { rows: ProgressRow[] }) {
  const total = progressTotal(rows);
  return <span role="status" className="kept-total"><span className="mono">{total[0]} / {total[1]}</span> <span>kept</span></span>;
}
