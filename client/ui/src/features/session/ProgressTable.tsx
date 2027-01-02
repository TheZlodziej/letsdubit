import { ColourSquare } from "../../components/Colour";
import { Icon } from "../../components/Icon";
import { Status, type StatusName } from "../../components/Status";
import { message, type Message } from "../../components/StatusBar";
import { andPeople } from "../../components/peopleList";
import { t } from "../../language";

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
  /** They had it and left: nobody waits for their lines (DUB-220). */
  left?: boolean;
  /** Their takes are on their way to the host (DUB-219). */
  sending?: boolean;
  kept: number;
  of: number;
}

/** Where a character is. */
export const statusOf = ({ original, away, host, left, sending, kept, of }: ProgressRow): StatusName =>
  original ? "original" : away && host ? "disconnected" : left ? "left" : sending && !away ? "sendingTakes" : kept >= of ? "done" : away ? "disconnected" : kept ? "recording" : "todo";

const COLS = { gridTemplateColumns: "48px minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1.6fr) 144px" };

/** Lines kept, and how many there are to record, in all. */
export const progressTotal = (rows: ProgressRow[]): [number, number] =>
  rows.filter((r) => !r.original).reduce<[number, number]>((n, r) => [n[0] + r.kept, n[1] + r.of], [0, 0]);

/** Every line someone is still to record has a take (DUB-138). */
export const allSaved = (rows: ProgressRow[]): boolean => progressTotal(rows)[1] > 0 && rows.every((r) => r.original || r.left || r.kept >= r.of);

/** What comes next, for the status bar (DUB-138): that you have nothing to record, who still records once your lines are
 *  done, and what ends it. `host`: who ends the recording, null when that's you. */
export function whatNext(rows: ProgressRow[], host: string | null): (Message | null)[] {
  if (!rows.length) return [];
  const left = rows.filter((r) => !r.original && !r.left && r.kept < r.of);
  const mine = rows.some((r) => r.mine);
  const names = [...new Set(left.map((r) => r.who))];
  return [
    // The host has the others to look after, and that comes first (DUB-220).
    message("info", !mine && !!host && t("progress.no_character")),
    // Who left could have said more: "Everyone is done." would hide the lines that are missing (DUB-220).
    !left.length && !host && rows.some((r) => r.left && r.kept < r.of) ? null
      : !left.length ? message("ok", host ? t("progress.all_done_host", { host }) : t("progress.all_done"))
      : left.some((r) => r.mine) ? null
      : message("work", [mine && t("progress.you_done"), t("progress.waiting_for", { names: andPeople(names), n: names.length })].filter(Boolean).join(" ")),
  ];
}

/** `onRemove`: removes a player who lost the connection, so nobody waits for them (DUB-219). */
export function ProgressTable({ rows, onRemove }: { rows: ProgressRow[]; onRemove?: (who: string) => void }) {
  return (
    <main className="main">
      <h1 className="sr">{t("progress.title")}</h1>
      <div className="scroll">
        <div role="table" aria-label={t("progress.title")} className="card table progress-table">
          <div role="row" className="th" style={COLS}>
            <span role="columnheader" className="c-mid">{t("common.colour")}</span><span role="columnheader">{t("common.character")}</span><span role="columnheader">{t("progress.player")}</span>
            <span role="columnheader">{t("common.saved")}</span><span role="columnheader" className="c-mid">{t("progress.status")}</span>
          </div>
          {rows.map((row, i) => {
            const { name, colour, who, original, left, kept, of } = row;
            const status = statusOf(row);
            return (
              <div key={name + i} role="row" aria-label={name} className="tr" style={COLS}>
                <span role="cell" className="c-mid"><ColourSquare colour={colour} /></span>
                <span role="cell" className="b cut">{name}</span>
                <span role="cell" className="srv-name"><span className="cut">{who}{left && <> <span className="lbl">{t("progress.left")}</span></>}</span>
                  {onRemove && status === "disconnected" && !row.host && <button type="button" className="btn sm" aria-label={t("lobby.remove", { name: who })} title={t("lobby.remove_hint", { name: who })} onClick={() => onRemove(who)}><Icon name="person-remove" />{t("common.remove")}</button>}</span>
                <span role="cell" className="bar-row">
                  {!original && <>
                    <progress max={of} value={kept} data-state={status === "done" ? "done" : undefined} aria-label={t("progress.lines_saved", { name })} />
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
  return <span role="status" className="kept-total"><span className="mono">{total[0]} / {total[1]}</span> <span>{t("progress.total_saved")}</span></span>;
}
