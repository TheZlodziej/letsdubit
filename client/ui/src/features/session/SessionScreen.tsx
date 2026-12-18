// H5 Session (DUB-12): everyone's progress while recording; the host records their own characters from here.
import type { LobbyView, Script } from "../../ports";
import { Icon } from "../../components/Icon";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useState } from "react";
import { ProgressKept, ProgressTable, progressTotal } from "./ProgressTable";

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
  const partOf = (id: string) => view.cast?.find((x) => x.id === id)?.part ?? { kind: "nobody" as const };
  const rows = (script?.characters ?? []).map((c) => {
    const part = partOf(c.id);
    const of = script!.lines.filter((l) => l.character === c.id).length;
    return {
      name: c.name, colour: c.colour, of,
      kept: Math.min(view.cast?.find((x) => x.id === c.id)?.kept ?? 0, of),
      original: part.kind === "original",
      away: part.kind === "player" && !view.players.find((p) => p.name === part.name)?.connected,
      who: part.kind === "host" ? `${hostName} (you)` : part.kind === "player" ? part.name : part.kind === "original" ? "Original voice" : "Nobody",
    };
  });
  // Ending before every line is kept asks first (Jakub, 18 Dec 03:56).
  const [asking, setAsking] = useState(false);
  const [kept, of] = progressTotal(rows);
  const left = of - kept;
  const end = () => (left > 0 ? setAsking(true) : onEnd?.());
  return (
    <>
      <ProgressTable rows={rows} />
      <footer className="footer">
        <div role="status" className="footer-status"><ProgressKept rows={rows} /></div>
        {/* One button for all the host's characters (Jakub, 18 Dec 01:01). */}
        {script?.characters.some((c) => partOf(c.id).kind === "host") && <button type="button" className="btn" onClick={onRecord}><Icon name="mic" size={14} />Record your lines</button>}
        <button type="button" className="btn pri" disabled={!onEnd} onClick={end}>End recording</button>
      </footer>
      {asking && (
        <ConfirmDialog title="End recording?" yes="End recording" no="Keep recording" onYes={() => { setAsking(false); onEnd?.(); }} onNo={() => setAsking(false)}>
          {left === 1 ? "1 line has no take yet. It keeps the original voice." : `${left} lines have no take yet. They keep the original voice.`}
        </ConfirmDialog>
      )}
    </>
  );
}
