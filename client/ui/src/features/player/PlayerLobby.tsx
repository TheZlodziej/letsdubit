import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useState } from "react";
import type { ClipboardPort, PlayerView } from "../../ports";
import { Icon } from "../../components/Icon";
import { ColourSquare } from "../../components/Colour";
import { Empty } from "../../components/Empty";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { ConnectionStatus, connectionOf } from "../../components/ConnectionStatus";
import { MicField } from "./MicPanel";
import { NameField } from "../play/NameField";
import { PersonRow } from "../lobby/LobbyScreen";
import { PartyAddress, useSaid } from "../lobby/PartyAddress";
import { partyMessage } from "../profile/rules";
import { bareAddress, othersUrl } from "../local-server/address";
import { NO_CHARACTER } from "../session/ProgressTable";
import type { Mic } from "./useMic";
import { RecordYourLines, clipsMissing } from "./RecordYourLines";

const CAST_COLS = { gridTemplateColumns: "24px 48px minmax(0, 1.4fr) 48px minmax(0, 1.4fr) 72px" };

/** A connection problem, shown in the footer's status area instead of "Waiting for …". */
export function problem(view: PlayerView): string | null {
  const host = view.hostName ?? "The host";
  return view.status === "reconnecting" ? "Connection lost. Reconnecting…"
    : view.hostAway ? `${host} lost connection. Waiting for them to come back.`
    : null;
}

/** Asked before a player leaves a party that is recording, wherever they leave it. */
export const LEAVE_PARTY = { title: "Leave the party?", text: "The recording is still going on. You leave it and the party.", yes: "Leave the party", no: "Cancel" } as const;

/** H8 Party lobby for a player (DUB-36): the host's cast, read only, and the Party panel; or why the party ended. */
export function PlayerLobby({ view, mic, address, clipboard, onAgain, onLeave, onRename, onRecord }: {
  view: PlayerView; mic: Mic;
  /** The local server joined, shown in place of a code. */
  address?: string;
  /** To copy the address (DUB-159). */
  clipboard?: ClipboardPort;
  onAgain: () => void; onLeave?: () => void;
  /** A new name in the party (DUB-36). */
  onRename?: (name: string) => void;
  /** Back to Record while the party records (DUB-38). */
  onRecord?: () => void;
}) {
  const [nameMsg, setNameMsg] = useState("");
  const copied = useSaid();
  const shared = !view.code && address ? othersUrl(address) : null;
  const [leaving, setLeaving] = useState(false);
  // The lobby stays as it was, without what no longer works, and the status bar says why (Jakub, 22 Dec 18:37).
  const over = view.status === "ended";
  const host = view.hostName ?? "the host";
  // Who plays what (DUB-9), and the clips each of my characters has (DUB-10).
  const roles = view.roles ?? [];
  const have = (name: string, lines: number) => Math.min(view.clips?.find((c) => c.character === name)?.count ?? 0, lines);
  const others = view.people.filter((p) => p.peer !== view.me);
  return (
    <>
      <div className="panes">
        <main className="card lobby-main" aria-label="Cast">
          <div className="cast-top">
            <h2 className="h2 grow">Cast</h2>
            <span>Project</span>
            <span className="b cut">{view.project || "Not picked yet"}</span>
          </div>
          <div className="th" style={CAST_COLS}><span className="c-num">#</span><span className="c-mid">Colour</span><span>Character</span><span className="c-num">Lines</span><span>Played by</span><span className="c-num">{view.recording ? "Kept" : "Clips"}</span></div>
          {roles.length === 0
            ? <Empty>{over ? "No project was picked." : `The cast shows up here once ${host} picks a project.`}</Empty>
            : roles.map((r, i) => {
                const mine = r.playedBy === view.name;
                return (
                  <div key={r.name + i} className="tr" style={CAST_COLS} data-character={r.name}>
                    <span className="lbl mono c-num">{i + 1}</span>
                    <span className="c-mid"><ColourSquare colour={r.colour} /></span>
                    <span className="b cut">{r.name}</span>
                    <span className="mono c-num">{r.lines}</span>
                    <span className="cut">{mine ? "You" : r.playedBy ?? "Original voice"}</span>
                    <span className="mono c-num" aria-label={!view.recording && mine ? `${r.name} clips downloaded` : undefined}>
                      {view.recording ? (r.playedBy ? `${Math.min(r.kept ?? 0, r.lines)} / ${r.lines}` : "") : mine ? `${have(r.name, r.lines)} / ${r.lines}` : ""}
                    </span>
                  </div>
                );
              })}
        </main>
        <aside className="card lobby-side" aria-label="Party" data-over={over || undefined}>
          <div className="phd"><h2>Party</h2>{view.code && <ConnectionStatus connection={connectionOf(view)} />}</div>
          <div className="party-me">
            <div>
              <div className="lbl">{view.hostName ? `${view.hostName}’s party` : "Party"}</div>
              <div className="row party-row">
                {shared && clipboard && !over ? <PartyAddress address={shared} clipboard={clipboard} say={copied.say} /> : (
                  <span className="grow">
                    {view.code
                      ? <span className="party-code">{view.code}</span>
                      : <span className="party-address">{shared && bareAddress(shared)}</span>}
                  </span>
                )}
                {onLeave && !over && <button type="button" className="btn sq del" aria-label="Leave party" title="Leave party" onClick={() => (view.recording ? setLeaving(true) : onLeave())}><Icon name="leave" /></button>}
              </div>
            </div>
            {!over && <>
              <NameField name={view.name} onRename={onRename} error={view.renameError} onError={setNameMsg} />
              <MicField mic={mic} />
            </>}
          </div>
          <div className="phd people-h"><h2>People</h2><span className="count">{view.people.length + 1}</span></div>
          <PersonRow name={host === "the host" ? "Host" : host} device="Desktop" connected={over ? undefined : !view.hostAway} host />
          {view.people.filter((p) => p.peer === view.me).map((p) => (
            <PersonRow key={p.peer} name={`${p.name} (you)`} device={p.device === "browser" ? "Browser" : "Desktop"} connected={over ? undefined : p.connected} />
          ))}
          {others.map((p) => (
            <PersonRow key={p.peer} name={p.name} device={p.device === "browser" ? "Browser" : "Desktop"} connected={over ? undefined : p.connected} />
          ))}
        </aside>
      </div>
      <StatusBar messages={[
        ...errors(over ? "" : nameMsg, copied.problem ? copied.text : ""),
        over ? message(view.ended === "kicked" ? "err" : "info", view.ended === "kicked" ? partyMessage.removed : "The party ended.")
          : problem(view) ? message(view.status === "reconnecting" ? "back" : "lost", problem(view))
          : message("work", (view.recording && clipsMissing(view)) || (view.recording ? "Recording" : `Waiting for ${host} to start`)),
        !over && !!view.recording && roles.length > 0 && !roles.some((r) => r.playedBy === view.name) && message("info", NO_CHARACTER),
        !copied.problem && message("ok", copied.text),
      ]}>
        {/* Back to Record, one button for all my characters (Jakub, 18 Dec 01:01). */}
        {over && <button type="button" className="btn pri" onClick={onAgain}><Icon name="join" />Join another party</button>}
        {!over && view.recording && onRecord && <RecordYourLines view={view} onRecord={onRecord} />}
      </StatusBar>
      {leaving && onLeave && !over && (
        <ConfirmDialog kind="warn" title={LEAVE_PARTY.title} yes={LEAVE_PARTY.yes} no={LEAVE_PARTY.no} onNo={() => setLeaving(false)} onYes={() => { setLeaving(false); onLeave(); }}>
          {LEAVE_PARTY.text}
        </ConfirmDialog>
      )}
    </>
  );
}
