import type { PlayerView } from "../../ports";
import { Icon } from "../../components/Icon";
import { MicPicker } from "./MicPanel";
import type { Mic } from "./useMic";

const PEOPLE_COLS = { gridTemplateColumns: "16px minmax(0, 1fr) 110px" };
const CAST_COLS = { gridTemplateColumns: "36px 56px minmax(0, 1.4fr) 60px minmax(0, 1.4fr)" };

function Banner({ view }: { view: PlayerView }) {
  const host = view.hostName ?? "The host";
  const text =
    view.status === "reconnecting" ? "Connection lost. Reconnecting…"
    : view.hostAway ? `${host} lost connection. Waiting for them to come back.`
    : null;
  if (!text) return null;
  return <div role="alert" className="banner"><span className="banner-dot" />{text}</div>;
}

/** P2 Lobby for a player: you play, microphone, people, cast; or why the party ended. */
export function PlayerLobby({ view, mic, onAgain }: { view: PlayerView; mic: Mic; onAgain: () => void }) {
  if (view.status === "ended") {
    return (
      <main className="ended">
        <strong role="alert">{view.ended === "kicked" ? "The host removed you from the party." : "The party ended."}</strong>
        <button type="button" className="btn pri" onClick={onAgain}><Icon name="join" />Join another party</button>
      </main>
    );
  }
  const host = view.hostName ?? "the host";
  const people = [
    { key: "host", name: `${host} (host)`, status: view.hostAway ? "Disconnected" : "Ready", connected: !view.hostAway },
    ...view.people.map((p) => ({
      key: String(p.peer),
      name: p.peer === view.me ? `${p.name} (you)` : p.name,
      status: !p.connected ? "Disconnected" : p.micReady ? "Mic ready" : "Connected",
      connected: p.connected,
    })),
  ];
  return (
    <>
      <Banner view={view} />
      <div className="lobby">
        <aside className="lobby-side">
          <div className="phd"><span>You play</span></div>
          <div style={{ padding: "14px 12px", borderBottom: "1px solid var(--line)" }}>
            <span className="lbl">The host picks characters before starting.</span>
          </div>
          <div className="phd">
            <span>Microphone</span>
            {mic.state === "allowed" && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--ok)" }}>Ready</span>}
          </div>
          <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10, borderBottom: "1px solid var(--line)" }}>
            <MicPicker mic={mic} label="Microphone" meterHeight={8} />
          </div>
          <div className="phd"><span>People</span><span className="lbl mono" style={{ fontWeight: 400 }}>{people.length}</span></div>
          {people.map((p) => (
            <div key={p.key} className="person" style={PEOPLE_COLS}>
              <span className="person-dot" style={p.connected ? { background: "var(--ok)" } : { border: "1.5px solid var(--muted)" }} />
              <span style={{ fontWeight: 500, color: p.connected ? "var(--text)" : "var(--muted)" }}>{p.name}</span>
              <span style={{ fontSize: 12, color: p.connected ? "var(--ok)" : "var(--muted)" }}>{p.status}</span>
            </div>
          ))}
        </aside>
        <main className="lobby-main">
          <div className="phd"><span>Cast</span></div>
          <div className="th" style={CAST_COLS}><span>#</span><span>Colour</span><span>Character</span><span>Lines</span><span>Played by</span></div>
          <div className="empty"><span>The cast shows up here once {host} picks a project.</span></div>
        </main>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">
          <svg className="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2.4" aria-hidden="true">
            <circle cx="12" cy="12" r="7" opacity=".3" /><path d="M12 5a7 7 0 0 1 7 7" />
          </svg>
          <span>Waiting for {host} to start</span>
        </div>
      </footer>
    </>
  );
}
