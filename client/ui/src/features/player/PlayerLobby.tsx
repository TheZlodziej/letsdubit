import { useState } from "react";
import type { PlayerView } from "../../ports";
import { Icon } from "../../components/Icon";
import { Notices, errorItems } from "../../components/Notices";
import { ConnectionStatus, playerConnection } from "../../components/ConnectionStatus";
import { MicField } from "./MicPanel";
import { NameField } from "../play/NameField";
import { PersonRow } from "../lobby/LobbyScreen";
import type { Mic } from "./useMic";
import { RecordYourLines } from "./RecordYourLines";

const CAST_COLS = { gridTemplateColumns: "36px 56px minmax(0, 1.4fr) 60px minmax(0, 1.4fr) 90px" };

/** A connection problem, shown in the footer's status area instead of "Waiting for …". */
export function problem(view: PlayerView): string | null {
  const host = view.hostName ?? "The host";
  return view.status === "reconnecting" ? "Connection lost. Reconnecting…"
    : view.hostAway ? `${host} lost connection. Waiting for them to come back.`
    : null;
}

/** H8 Party lobby for a player (DUB-36): the host's cast, read only, and the Party panel; or why the party ended. */
export function PlayerLobby({ view, mic, address, onAgain, onLeave, onRename, onRecord }: {
  view: PlayerView; mic: Mic;
  /** The local server joined, shown in place of a code. */
  address?: string;
  onAgain: () => void; onLeave?: () => void;
  /** A new name in the party (DUB-36). */
  onRename?: (name: string) => void;
  /** Back to Record while the party records (DUB-38). */
  onRecord?: () => void;
}) {
  const [nameMsg, setNameMsg] = useState("");
  if (view.status === "ended") {
    return (
      <main className="ended">
        <strong role="alert">{view.ended === "kicked" ? "The host removed you from the party." : "The party ended."}</strong>
        <button type="button" className="btn pri" onClick={onAgain}><Icon name="join" />Join another party</button>
      </main>
    );
  }
  const host = view.hostName ?? "the host";
  // Who plays what (DUB-9), and the clips each of my characters has (DUB-10).
  const roles = view.roles ?? [];
  const have = (name: string, lines: number) => Math.min(view.clips?.find((c) => c.character === name)?.count ?? 0, lines);
  const others = view.people.filter((p) => p.peer !== view.me);
  return (
    <>
      <div className="lobby">
        <main className="lobby-main">
          <div className="phd"><span>Cast</span></div>
          <div className="toolbar">
            <span className="lbl" style={{ paddingLeft: 4 }}>Project</span>
            <span style={{ fontWeight: 500, color: "var(--text)" }}>{view.project || "Not picked yet"}</span>
          </div>
          <div className="th" style={CAST_COLS}><span className="c-num">#</span><span className="c-mid">Colour</span><span>Character</span><span className="c-num">Lines</span><span>Played by</span><span className="c-num">{view.recording ? "Kept" : "Clips"}</span></div>
          {roles.length === 0
            ? <div className="empty"><span>The cast shows up here once {host} picks a project.</span></div>
            : roles.map((r, i) => {
                const mine = r.playedBy === view.name;
                return (
                  <div key={r.name + i} className="person" style={CAST_COLS} data-character={r.name}>
                    <span className="lbl mono c-num">{i + 1}</span>
                    <span className="c-mid" style={{ width: 14, height: 14, background: r.colour }} aria-label={`Colour ${r.colour}`} />
                    <span style={{ fontWeight: 500, color: "var(--text)" }}>{r.name}</span>
                    <span className="mono c-num">{r.lines}</span>
                    <span className="lbl">{mine ? "You" : r.playedBy ?? "Original voice"}</span>
                    <span className="lbl mono c-num" aria-label={!view.recording && mine ? `${r.name} clips downloaded` : undefined}>
                      {view.recording ? (r.playedBy ? `${Math.min(r.kept ?? 0, r.lines)} / ${r.lines}` : "") : mine ? `${have(r.name, r.lines)} / ${r.lines}` : ""}
                    </span>
                  </div>
                );
              })}
        </main>
        <aside className="lobby-side" aria-label="Party">
          <div className="phd"><span>Party</span>{view.code && <ConnectionStatus connection={playerConnection(view)} />}</div>
          <div className="party-top">
            <div className="party-top-row">
              <div style={{ minWidth: 0 }}>
                <div className="lbl">{view.hostName ? `${view.hostName}’s party` : "Party"}</div>
                {view.code
                  ? <div className="party-code">{view.code}</div>
                  : address && <div className="party-address">{address}</div>}
              </div>
              {onLeave && <button type="button" className="btn" onClick={onLeave}><Icon name="close" size={14} />Leave party</button>}
            </div>
          </div>
          <div className="party-me">
            <NameField name={view.name} onRename={onRename} error={view.renameError} onError={setNameMsg} />
            <MicField mic={mic} />
          </div>
          <div className="phd"><span>People</span><span className="count mono">{view.people.length + 1}</span></div>
          <PersonRow name={host === "the host" ? "Host" : host} device="Desktop" connected={!view.hostAway} host />
          {view.people.filter((p) => p.peer === view.me).map((p) => (
            <PersonRow key={p.peer} name={`${p.name} (you)`} device={p.device === "browser" ? "Browser" : "Desktop"} connected={p.connected} />
          ))}
          {others.map((p) => (
            <PersonRow key={p.peer} name={p.name} device={p.device === "browser" ? "Browser" : "Desktop"} connected={p.connected} />
          ))}
        </aside>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">
          <Notices items={[...errorItems(nameMsg), problem(view)
            ? <><span className="banner-dot" /><span>{problem(view)}</span></>
            : <>
          <svg className="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2.4" aria-hidden="true">
            <circle cx="12" cy="12" r="7" opacity=".3" /><path d="M12 5a7 7 0 0 1 7 7" />
          </svg>
          <span>{view.recording ? "Recording" : `Waiting for ${host} to start`}</span>
            </>]} />
        </div>
        {/* Back to Record, one button for all my characters (Jakub, 18 Dec 01:01). */}
        {view.recording && onRecord && <RecordYourLines view={view} onRecord={onRecord} />}
      </footer>
    </>
  );
}
