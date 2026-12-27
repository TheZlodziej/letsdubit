// A player's Progress (DUB-38). Jakub, 18 Dec 12:52: "The players do not see progress screen (they should be, and should
// also start in it)".
import type { PlayerView } from "../../ports";
import { RecordYourLines, clipsMissing } from "../player/RecordYourLines";
import { StatusBar, message } from "../../components/StatusBar";
import { problem } from "../player/PlayerLobby";
import { ProgressKept, ProgressTable, whatNext, type ProgressRow } from "./ProgressTable";
import { t } from "../../language";

/** Everyone's characters, as a player sees them. */
export const rowsOf = (view: PlayerView): ProgressRow[] => (view.roles ?? []).map((r) => ({
  name: r.name, colour: r.colour, of: r.lines,
  kept: Math.min(r.kept ?? 0, r.lines),
  // Recording starts only once everyone is cast, so a character nobody plays keeps its voice.
  original: !r.playedBy,
  mine: r.playedBy === view.name,
  host: !!r.playedBy && r.playedBy === view.hostName,
  away: r.playedBy === view.hostName ? view.hostAway : r.playedBy !== view.name && !view.people.find((p) => p.name === r.playedBy)?.connected,
  who: !r.playedBy ? t("common.original_voice") : r.playedBy === view.name ? t("common.name_you", { name: r.playedBy }) : r.playedBy,
}));

export function PlayerProgress({ view, onRecord }: { view: PlayerView; onRecord: () => void }) {
  const rows = rowsOf(view);
  const wrong = problem(view);
  return (
    <>
      <ProgressTable rows={rows} />
      <StatusBar lead={<ProgressKept rows={rows} />} messages={wrong
        ? [message(view.status === "reconnecting" ? "back" : "lost", wrong)]
        : [message("work", clipsMissing(view)), ...whatNext(rows, view.hostName ?? t("common.the_host"))]}>
        <RecordYourLines view={view} onRecord={onRecord} />
      </StatusBar>
    </>
  );
}
