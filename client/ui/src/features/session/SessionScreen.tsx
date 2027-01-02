// H5 Session (DUB-12): everyone's progress while recording; the host records their own characters from here.
import type { LobbyView, Script } from "../../ports";
import { StatusBar } from "../../components/StatusBar";
import { Icon } from "../../components/Icon";
import { useState } from "react";
import { EndRecordingDialog } from "./EndRecordingDialog";
import { ProgressKept, ProgressTable, allSaved, whatNext, type ProgressRow } from "./ProgressTable";
import { PlayTakes, TakesPlayer } from "../record/TakesPlayer";
import type { RowSource } from "../record/useTakesRow";
import { RemovePlayerDialog } from "../lobby/RemovePlayerDialog";
import { takingNow, waitingTakes } from "./waitingTakes";
import { t } from "../../language";

interface Props {
  view: LobbyView;
  script: Script | null;
  hostName: string;
  /** Opens Record for the host's own characters. */
  onRecord: () => void;
  /** The host's own takes, to play them in a row (DUB-209). */
  own?: RowSource;
  /** Opens Export (DUB-13). */
  onEnd?: () => void;
  /** Asks, then ends the game without a video (finding 30). */
  onCancel: () => void;
  /** Removes a player who doesn't come back (DUB-219). */
  onRemove?: (peer: number) => void;
}

const partOf = (view: LobbyView, id: string) => view.cast?.find((x) => x.id === id)?.part ?? { kind: "original" as const };

function progressRows(view: LobbyView, script: Script | null, hostName: string): ProgressRow[] {
  return (script?.characters ?? []).map((c) => {
    const part = partOf(view, c.id);
    const player = part.kind === "player" ? view.players.find((p) => p.name === part.name) : undefined;
    const left = part.kind === "original" ? view.cast?.find((x) => x.id === c.id)?.left : null;
    const of = script!.lines.filter((l) => l.character === c.id).length;
    return {
      name: c.name, colour: c.colour, of,
      kept: Math.min(view.cast?.find((x) => x.id === c.id)?.kept ?? 0, of),
      original: part.kind === "original" && !left,
      left: !!left,
      mine: part.kind === "host",
      host: part.kind === "host",
      away: part.kind === "host" ? view.status === "reconnecting" : part.kind === "player" && !player?.connected,
      sending: !!player && !!view.sending?.some((s) => s.peer === player.peer),
      who: part.kind === "host" ? t("common.name_you", { name: hostName }) : part.kind === "player" ? part.name : left ?? t("common.original_voice"),
    };
  });
}

/** How many lines would keep the original voice if the game ended now, also a friend's who left (DUB-148). */
export const linesLeft = (view: LobbyView): number => (view.cast ?? []).reduce((n, c) => n + (c.missing ?? 0), 0);

export function everyoneDone(view: LobbyView, script: Script | null): boolean {
  return allSaved(progressRows(view, script, ""));
}

/** The players' part of it: in Record the host's own lines are counted from their takes, also ones not kept yet (DUB-134). */
export const playersLinesLeft = (view: LobbyView): number =>
  linesLeft({ ...view, cast: view.cast?.filter((c) => c.part.kind !== "host") });

export function SessionScreen({ view, script, hostName, onRecord, own, onEnd, onCancel, onRemove }: Props) {
  const rows = progressRows(view, script, hostName);
  // Ending before every line is kept asks first (Jakub, 18 Dec 03:56).
  const [asking, setAsking] = useState(false);
  const [watching, setWatching] = useState(false);
  const left = linesLeft(view);
  // Every take has to be here first, so nothing is asked about them (Jakub, 2 Jan).
  const waiting = waitingTakes(view);
  const taking = takingNow(view);
  const [removing, setRemoving] = useState<number | null>(null);
  const leaver = view.players.find((p) => p.peer === removing);
  const mine = rows.filter((r) => r.mine);
  // The bright button: Record your lines until the host's are all saved, then Play, and End recording once everyone is done (Jakub, 1 Jan).
  const toRecord = rows.some((r) => r.mine && r.kept < r.of);
  const end = () => (left > 0 || taking.length ? setAsking(true) : onEnd?.());
  return (
    <>
      <ProgressTable rows={rows} onRemove={onRemove && ((who) => setRemoving(view.players.find((p) => p.name === who)?.peer ?? null))} />
      <StatusBar lead={<ProgressKept rows={rows} />} messages={waiting.length ? waiting : whatNext(rows, null)}>
        <button type="button" className="btn" onClick={onCancel}>{t("progress.cancel")}</button>
        {own && <PlayTakes rows={mine} next={left > 0} onPlay={() => setWatching(true)} />}
        {/* One button for all the host's characters (Jakub, 18 Dec 01:01); off without any (1 Jan: "the buttons should be the same, just disabled"). */}
        <button type="button" className={toRecord ? "btn pri" : "btn"} disabled={!mine.length} onClick={onRecord}><Icon name="mic" />{t("common.record_your_lines")}</button>
        {/* Red while lines are missing, as Stop is; then it's what the host does next (Jakub, 26 Dec, DUB-195). The icon goes with it (DUB-210). */}
        <button type="button" className={left > 0 ? "btn danger" : toRecord ? "btn" : "btn pri"} disabled={!onEnd || !!waiting.length} data-why={!!waiting.length || undefined} title={waiting.map((m) => m.text).join(" ") || undefined} onClick={end}><Icon name={left > 0 ? "close" : "finish"} />{t("common.end_recording")}</button>
      </StatusBar>
      {watching && own && <TakesPlayer source={own} onClose={() => setWatching(false)} />}
      {leaver && <RemovePlayerDialog recording name={leaver.name} plays onNo={() => setRemoving(null)} onYes={() => { setRemoving(null); onRemove?.(leaver.peer); }} />}
      {asking && !waiting.length && <EndRecordingDialog left={left} taking={taking} onYes={() => { setAsking(false); onEnd?.(); }} onNo={() => setAsking(false)} />}
    </>
  );
}
