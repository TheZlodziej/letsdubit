import { DeviceIcon } from "../../components/DeviceIcon";
import type { PlayerView } from "../../ports";
import { Icon } from "../../components/Icon";
import { ConnectionStatus, playerConnection } from "../../components/ConnectionStatus";
import { MicPicker } from "./MicPanel";
import type { Mic } from "./useMic";

const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) 16px" };
const CAST_COLS = { gridTemplateColumns: "36px 56px minmax(0, 1.4fr) 60px minmax(0, 1.4fr) 90px" };

/** A connection problem, shown in the footer's status area instead of "Waiting for …". */
function problem(view: PlayerView): string | null {
  const host = view.hostName ?? "The host";
  return view.status === "reconnecting" ? "Connection lost. Reconnecting…"
    : view.hostAway ? `${host} lost connection. Waiting for them to come back.`
    : null;
}

/** P2 Lobby for a player: you play, microphone, people, cast; or why the party ended. */
export function PlayerLobby({ view, mic, onAgain, onLeave, onRecord }: { view: PlayerView; mic: Mic; onAgain: () => void; onLeave?: () => void; onRecord?: () => void }) {
  if (view.status === "ended") {
    return (
      <main className="ended">
        <strong role="alert">{view.ended === "kicked" ? "The host removed you from the party." : "The party ended."}</strong>
        <button type="button" className="btn pri" onClick={onAgain}><Icon name="join" />Join another party</button>
      </main>
    );
  }
  const host = view.hostName ?? "the host";
  // Who plays what, and my own parts (DUB-9).
  const roles = view.roles ?? [];
  const mine = roles.filter((r) => r.playedBy === view.name);
  const people = [
    { key: "host", name: `${host} (host)`, device: "Desktop", connected: !view.hostAway },
    ...view.people.map((p) => ({
      key: String(p.peer),
      name: p.peer === view.me ? `${p.name} (you)` : p.name,
      device: p.device === "browser" ? "Browser" : "Desktop",
      connected: p.connected,
    })),
  ];
  return (
    <>
      <div className="lobby">
        <main className="lobby-main">
          <div className="phd"><span>Cast</span></div>
          <div className="th" style={CAST_COLS}><span className="c-num">#</span><span className="c-mid">Colour</span><span>Character</span><span className="c-num">Lines</span><span>Played by</span><span className="c-num">{view.recording ? "Kept" : ""}</span></div>
          {roles.length === 0
            ? <div className="empty"><span>The cast shows up here once {host} picks a project.</span></div>
            : roles.map((r, i) => (
                <div key={r.name + i} className="person" style={CAST_COLS} data-character={r.name}>
                  <span className="lbl mono c-num">{i + 1}</span>
                  <span className="c-mid" style={{ width: 14, height: 14, background: r.colour }} aria-label={`Colour ${r.colour}`} />
                  <span style={{ fontWeight: 500, color: "var(--text)" }}>{r.name}</span>
                  <span className="mono c-num">{r.lines}</span>
                  <span className="lbl">{r.playedBy === view.name ? "You" : r.playedBy ?? "Nobody yet"}</span>
                  <span className="lbl mono c-num">{view.recording && r.playedBy ? `${Math.min(r.kept ?? 0, r.lines)} / ${r.lines}` : ""}</span>
                </div>
              ))}
        </main>
        <aside className="lobby-side" aria-label="Lobby">
          <div className="phd"><span>You play</span>{view.code && <ConnectionStatus connection={playerConnection(view)} />}</div>
          {mine.length
            ? <ul aria-label="Your characters" style={{ listStyle: "none", margin: 0, padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                {mine.map((r, i) => {
                  const have = Math.min(view.clips?.find((c) => c.character === r.name)?.count ?? 0, r.lines);
                  return (
                    <li key={r.name + i} style={{ padding: "6px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ width: 10, height: 10, background: r.colour, flex: "none" }} aria-hidden="true" />
                        <span style={{ fontWeight: 500, color: "var(--text)", flex: 1 }}>{r.name}</span>
                        <span className="lbl mono">{r.lines === 1 ? "1 line" : `${r.lines} lines`}</span>
                      </span>
                      <span className="ilb" style={{ margin: 0 }}>Clips downloaded</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <progress max={r.lines} value={have} aria-label={`${r.name} clips downloaded`} style={{ flex: 1 }}>{have} of {r.lines}</progress>
                        <span className="lbl mono">{have} / {r.lines}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            : <div style={{ padding: "14px 12px", borderBottom: "1px solid var(--line)" }}>
                <span className="lbl">The host hasn't given you a part yet.</span>
              </div>}
          <div className="phd">
            <span>Microphone</span>
            {mic.state === "allowed" && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--ok)" }}>Ready</span>}
          </div>
          <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10, borderBottom: "1px solid var(--line)" }}>
            {/* Test mic while waiting for the start (Jakub, 17 Dec 23:54). */}
            <MicPicker mic={mic} label="Microphone" meterHeight={8} test />
          </div>
          <div className="phd"><span>People</span><span className="count mono">{people.length}</span></div>
          {people.map((p) => (
            <div key={p.key} className="person" style={PEOPLE_COLS}>
              <span className="srv-name">
                <DeviceIcon device={p.device} />
                <span style={{ fontWeight: 500, color: p.connected ? "var(--text)" : "var(--muted)" }}>{p.name}</span>
              </span>
              <span className="person-dot" style={p.connected ? { background: "var(--ok)" } : { border: "1.5px solid var(--muted)" }}
                title={p.connected ? "Connected" : "Disconnected"} />
            </div>
          ))}
        </aside>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">
          {problem(view)
            ? <><span className="banner-dot" /><span>{problem(view)}</span></>
            : <>
          <svg className="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2.4" aria-hidden="true">
            <circle cx="12" cy="12" r="7" opacity=".3" /><path d="M12 5a7 7 0 0 1 7 7" />
          </svg>
          <span>{view.recording ? "Recording" : `Waiting for ${host} to start`}</span>
            </>}
        </div>
        {/* Back to Record, one button for all my characters (Jakub, 18 Dec 01:01). */}
        {view.recording && mine.length > 0 && onRecord && <button type="button" className="btn pri" onClick={onRecord}><Icon name="mic" size={14} />Record your lines</button>}
        {onLeave && <button type="button" className="btn" onClick={onLeave}><Icon name="close" size={14} />Leave party</button>}
      </footer>
    </>
  );
}
