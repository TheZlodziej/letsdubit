import { useEffect, useState } from "react";
import type { ClipboardPort, LobbyView, Profile } from "../../ports";
import { Icon } from "../../components/Icon";

interface Props {
  view: LobbyView;
  profile: Profile;
  clipboard: ClipboardPort;
  onHost: () => void;
}

const PEOPLE_COLS = { gridTemplateColumns: "16px minmax(0, 1fr) 90px 110px" };
const CAST_COLS = { gridTemplateColumns: "36px 56px minmax(0, 1.4fr) 60px minmax(0, 1.6fr) minmax(0, 1.2fr)" };

function CodePanel({ view, profile, clipboard, onHost }: Props) {
  const [copied, setCopied] = useState("");
  useEffect(() => setCopied(""), [view.code]);
  const copy = async (text: string, said: string) => {
    await clipboard.write(text);
    setCopied(said);
  };

  if (view.status === "unreachable") {
    return (
      <div className="code-box">
        <span role="alert">Can't reach the relay at {profile.relayUrl}. Check the address in Settings.</span>
        <span><button type="button" className="btn" onClick={onHost}>Try again</button></span>
      </div>
    );
  }
  if (view.status === "closed") {
    return (
      <div className="code-box">
        <span role="alert">This lobby closed.</span>
        <span><button type="button" className="btn pri" onClick={onHost}>Host a new party</button></span>
      </div>
    );
  }
  if (!view.code) {
    return <div className="code-box"><span className="lbl">Getting a code…</span></div>;
  }
  return (
    <div className="code-box">
      <span id="code" className="mono code">{view.code}</span>
      <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <button type="button" className="btn" aria-label="Copy lobby code" onClick={() => copy(view.code!, "Code copied")}><Icon name="copy" size={14} />Copy code</button>
        <button type="button" className="btn" aria-label="Copy join link" onClick={() => copy(view.joinLink ?? "", "Link copied")}><Icon name="link" size={14} />Copy link</button>
        <span role="status" className="lbl" style={{ color: "var(--ok)" }}>{copied}</span>
      </span>
      {view.joinLink && <span className="lbl mono">{view.joinLink.replace(/^https?:\/\//, "")}</span>}
    </div>
  );
}

/** H4 Lobby: code, people, cast (cast arrives with projects, DUB-6 and DUB-9). */
export function LobbyScreen(props: Props) {
  const { view, profile } = props;
  const people = [
    { key: "host", name: `${profile.name} (you, host)`, device: "Desktop", status: "Ready", connected: true },
    ...view.players.map((p) => ({
      key: String(p.peer), name: p.name, device: p.device === "browser" ? "Browser" : "Desktop",
      status: !p.connected ? "Disconnected" : p.micReady ? "Mic ready" : "Connected", connected: p.connected,
    })),
  ];
  return (
    <>
      <div className="lobby">
        <aside className="lobby-side">
          <div className="phd"><span>Lobby code</span></div>
          <CodePanel {...props} />
          <div className="phd"><span>People</span><span className="lbl mono" style={{ fontWeight: 400 }}>{people.length}</span></div>
          <div className="th" style={PEOPLE_COLS}><span /><span>Name</span><span>Device</span><span>Status</span></div>
          {people.map((p) => (
            <div key={p.key} className="person" style={PEOPLE_COLS}>
              <span className="person-dot" style={p.connected ? { background: "var(--ok)" } : { border: "1.5px solid var(--muted)" }} />
              <span style={{ fontWeight: 500, color: p.connected ? "var(--text)" : "var(--muted)" }}>{p.name}</span>
              <span className="lbl">{p.device}</span>
              <span style={{ fontSize: 12, color: p.connected ? "var(--ok)" : "var(--muted)" }}>{p.status}</span>
            </div>
          ))}
        </aside>
        <main className="lobby-main">
          <div className="phd"><span>Cast</span></div>
          <div className="toolbar">
            <label className="lbl" htmlFor="proj" style={{ paddingLeft: 4 }}>Project</label>
            <select id="proj" className="fld" style={{ width: 260 }} disabled><option>No projects yet</option></select>
          </div>
          <div className="th" style={CAST_COLS}><span>#</span><span>Colour</span><span>Character</span><span>Lines</span><span>Played by</span><span>Clips sent</span></div>
          <div className="empty"><span>Pick a project to see its characters here.</span></div>
        </main>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">
          <span style={{ fontSize: 12, color: "var(--muted)" }}>✕ No project picked</span>
        </div>
        <button type="button" className="btn pri" disabled>Start recording</button>
      </footer>
    </>
  );
}
