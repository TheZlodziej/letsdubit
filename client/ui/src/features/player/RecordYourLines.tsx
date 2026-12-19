import { Icon } from "../../components/Icon";
import type { PlayerView } from "../../ports";

/** A player's way to Record, one button for all their characters (Jakub, 18 Dec 01:01); it waits for their clips. */
export function RecordYourLines({ view, onRecord }: { view: PlayerView; onRecord: () => void }) {
  const mine = (view.roles ?? []).filter((r) => r.playedBy === view.name);
  if (!mine.length) return null;
  const waiting = !!view.clips && mine.some((r) => (view.clips!.find((c) => c.character === r.name)?.count ?? 0) < r.lines);
  return (
    <button type="button" className="btn pri" disabled={waiting} title={waiting ? "Waiting for clips from the host" : undefined} onClick={onRecord}>
      <Icon name="mic" size={14} />Record your lines</button>
  );
}
