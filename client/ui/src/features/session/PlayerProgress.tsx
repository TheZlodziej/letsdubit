// A player's Progress (DUB-38). Jakub, 18 Dec 12:52: "The players do not see progress screen (they should be, and should
// also start in it)".
import type { PlayerView } from "../../ports";
import { RecordYourLines } from "../player/RecordYourLines";
import { StatusBar, message } from "../../components/StatusBar";
import { problem } from "../player/PlayerLobby";
import { ProgressKept, ProgressTable } from "./ProgressTable";

export function PlayerProgress({ view, onRecord }: { view: PlayerView; onRecord: () => void }) {
  const rows = (view.roles ?? []).map((r) => ({
    name: r.name, colour: r.colour, of: r.lines,
    kept: Math.min(r.kept ?? 0, r.lines),
    // Recording starts only once everyone is cast, so a character nobody plays keeps its voice.
    original: !r.playedBy,
    away: r.playedBy === view.hostName ? view.hostAway : r.playedBy !== view.name && !view.people.find((p) => p.name === r.playedBy)?.connected,
    who: !r.playedBy ? "Original voice" : r.playedBy === view.name ? `${r.playedBy} (you)` : r.playedBy,
  }));
  const wrong = problem(view);
  return (
    <>
      <ProgressTable rows={rows} />
      <StatusBar lead={<ProgressKept rows={rows} />} messages={[message(view.status === "reconnecting" ? "back" : "lost", wrong)]}>
        <RecordYourLines view={view} onRecord={onRecord} />
      </StatusBar>
    </>
  );
}
