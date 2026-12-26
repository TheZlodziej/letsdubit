import { ColourSquare } from "../../components/Colour";
import { Status, type StatusName } from "../../components/Status";
import { message, type Message } from "../../components/StatusBar";
import { andPeople } from "../../components/peopleList";

// Everyone's progress while recording: the same table for the host and the players (DUB-12, DUB-38).
export interface ProgressRow {
  name: string;
  colour: string;
  /** "Ola", "Ola (you)" or "Original voice". */
  who: string;
  /** Yours to record. */
  mine: boolean;
  /** Keeps the original voice: nothing to record. */
  original: boolean;
  away: boolean;
  /** The host: with them away nothing goes on, also when their lines are done (DUB-157). */
  host?: boolean;
  kept: number;
  of: number;
}

const COLS = { gridTemplateColumns: "48px minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1.6fr) 144px" };

/** Lines kept, and how many there are to record, in all. */
export const progressTotal = (rows: ProgressRow[]): [number, number] =>
  rows.filter((r) => !r.original).reduce<[number, number]>((n, r) => [n[0] + r.kept, n[1] + r.of], [0, 0]);

export const NO_CHARACTER = "You have no character in this game. You can play in the next one.";

/** What comes next, for the status bar (DUB-138): that you have nothing to record, who still records once your lines are
 *  done, and what ends it. `host`: who ends the recording, null when that's you. */
export function whatNext(rows: ProgressRow[], host: string | null): (Message | null)[] {
  if (!rows.length) return [];
  const left = rows.filter((r) => !r.original && r.kept < r.of);
  const mine = rows.some((r) => r.mine);
  const waitingFor = andPeople([...new Set(left.map((r) => r.who))]);
  return [
    message("info", !mine && NO_CHARACTER),
    !left.length ? message("ok", host ? `Everyone is done. Waiting for ${host} to end the recording.` : "Everyone is done. End recording to get the video.")
      : left.some((r) => r.mine) ? null
      : message("work", `${mine ? "You're done. " : ""}Waiting for ${waitingFor}.`),
  ];
}

export function ProgressTable({ rows }: { rows: ProgressRow[] }) {
  return (
    <main className="main">
      <h1 className="sr">Progress</h1>
      <div className="scroll">
        <div role="table" aria-label="Progress" className="card table progress-table">
          <div role="row" className="th" style={COLS}>
            <span role="columnheader" className="c-mid">Colour</span><span role="columnheader">Character</span><span role="columnheader">Player</span>
            <span role="columnheader">Saved</span><span role="columnheader" className="c-mid">Status</span>
          </div>
          {rows.map(({ name, colour, who, original, away, host, kept, of }, i) => {
            const status: StatusName = original ? "original" : away && host ? "disconnected" : kept >= of ? "done" : away ? "disconnected" : kept ? "recording" : "todo";
            return (
              <div key={name + i} role="row" aria-label={name} className="tr" style={COLS}>
                <span role="cell" className="c-mid"><ColourSquare colour={colour} /></span>
                <span role="cell" className="b cut">{name}</span>
                <span role="cell" className="cut">{who}</span>
                <span role="cell" className="bar-row">
                  {!original && <>
                    <progress max={of} value={kept} data-state={status === "done" ? "done" : undefined} aria-label={`${name} lines saved`} />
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

/** "3 / 10 saved", first in the status bar. */
export function ProgressKept({ rows }: { rows: ProgressRow[] }) {
  const total = progressTotal(rows);
  return <span role="status" className="kept-total"><span className="mono">{total[0]} / {total[1]}</span> <span>saved</span></span>;
}
