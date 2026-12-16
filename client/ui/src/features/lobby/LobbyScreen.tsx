import { useEffect, useState } from "react";
import type { ClipboardPort, LobbyView, Profile, Project, ProjectsPort, Script } from "../../ports";
import { Icon } from "../../components/Icon";

interface Props {
  view: LobbyView;
  profile: Profile;
  clipboard: ClipboardPort;
  onHost: () => void;
  onRemove: (peer: number) => void;
  projects?: ProjectsPort;
  /** The project the party is for (picked here or with Host party on its row). */
  project?: string | null;
  onProject?: (id: string) => void;
  /** Dub alone: record every line yourself (DUB-11). */
  onDubAlone?: (project: Project) => void;
}

/** The ready projects to pick from, newest first. */
function useReady(projects?: ProjectsPort): Project[] | null {
  const [ready, setReady] = useState<Project[] | null>(null);
  useEffect(() => {
    if (!projects) return setReady([]);
    let live = true;
    projects.list().then((l) => live && setReady(l.filter((p) => p.state === "ready")), () => live && setReady([]));
    return () => { live = false; };
  }, [projects]);
  return ready;
}

/** The picked project's characters and lines (null while they load). */
function useCast(projects: ProjectsPort | undefined, id: string | null): Script | null {
  const [script, setScript] = useState<Script | null>(null);
  useEffect(() => {
    setScript(null);
    if (!projects || !id) return;
    let live = true;
    projects.script(id).then((s) => live && setScript(s), () => live && setScript({ characters: [], lines: [] }));
    return () => { live = false; };
  }, [projects, id]);
  return script;
}

const PEOPLE_COLS = { gridTemplateColumns: "16px minmax(0, 1fr) 80px 30px" };
const CAST_COLS = { gridTemplateColumns: "36px 56px minmax(0, 1.4fr) 60px minmax(0, 1.6fr) minmax(0, 1.2fr)" };

function CodePanel({ view, profile, clipboard, onHost, onCopied }: Props & { onCopied: (said: string) => void }) {
  const copy = async (text: string, said: string) => {
    try {
      await clipboard.write(text);
      onCopied(said);
    } catch {
      onCopied("Couldn't copy. Select the code and copy it yourself.");
    }
  };

  if (view.status === "idle") {
    return (
      <div className="code-box" data-not-hosting>
        <span className="lbl">To dub with others, get a code they can join with. Nothing is shared until you do.</span>
        {/* Its own full-width button (Jakub, 16 Dec). */}
        <button type="button" className="btn pri code-make" onClick={onHost}><Icon name="link" size={14} />Generate a code</button>
      </div>
    );
  }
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
        {view.joinLink && <button type="button" className="btn" title="A link for players joining from a browser" onClick={() => copy(view.joinLink!, "Link copied")}><Icon name="link" size={14} />Copy browser link</button>}
      </span>
    </div>
  );
}

/** H4 Lobby: the cast on the left, the lobby (code, people) in a right side panel. */
export function LobbyScreen(props: Props) {
  const { view, profile, onRemove, project, onProject } = props;
  const hosting = view.status !== "idle";
  // With nobody else here, starting means dubbing alone (Jakub, 16 Dec).
  const alone = view.players.length === 0;
  const ready = useReady(props.projects);
  const picked = ready?.find((p) => p.id === project) ?? null;
  const cast = useCast(props.projects, picked?.id ?? null);
  // Dubbing alone works (DUB-11); recording with players comes later.
  const startWhy = !alone ? "Recording with players isn't built yet" : !picked ? "Pick a project first" : !cast ? undefined : !cast.lines.length ? "Find or add lines first" : undefined;
  const startOk = alone && !!picked && !!cast && cast.lines.length > 0 && !!props.onDubAlone;
  // "Code copied" and the like go in the status bar for a few seconds.
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(""), 3000);
    return () => clearTimeout(t);
  }, [copied]);
  useEffect(() => setCopied(""), [view.code]);
  const people = [
    { key: "host", peer: null, name: hosting ? `${profile.name} (you, host)` : `${profile.name} (you)`, device: "Desktop", connected: true },
    ...view.players.map((p) => ({
      key: String(p.peer), peer: p.peer, name: p.name, device: p.device === "browser" ? "Browser" : "Desktop", connected: p.connected,
    })),
  ];
  return (
    <>
      <div className="lobby">
        <main className="lobby-main">
          <div className="phd"><span>Cast</span></div>
          <div className="toolbar">
            <label className="lbl" htmlFor="proj" style={{ paddingLeft: 4 }}>Project</label>
            {ready && ready.length > 0
              ? <select id="proj" className="fld" style={{ width: 260 }} value={picked?.id ?? ""} onChange={(e) => onProject?.(e.target.value)}>
                  {!picked && <option value="" disabled>Pick a project</option>}
                  {ready.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              : <select id="proj" className="fld" style={{ width: 260 }} disabled><option>No projects yet</option></select>}
          </div>
          <div className="th" style={CAST_COLS}><span>#</span><span>Colour</span><span>Character</span><span>Lines</span><span>Played by</span><span>Clips sent</span></div>
          {!picked
            ? <div className="empty"><span>Pick a project to see its characters here.</span></div>
            : cast && cast.characters.length === 0
              ? <div className="empty"><span>{picked.name} has no characters. Add them in the line editor (Projects, then Edit).</span></div>
              : cast?.characters.map((c, i) => (
                  <div key={c.id} className="person" style={CAST_COLS} data-character={c.name}>
                    <span className="lbl mono">{i + 1}</span>
                    <span style={{ width: 14, height: 14, background: c.colour }} aria-label={`Colour ${c.colour}`} />
                    <span style={{ fontWeight: 500, color: "var(--text)" }}>{c.name}</span>
                    <span className="mono">{cast.lines.filter((l) => l.character === c.id).length}</span>
                    <span className="lbl">{alone ? "You" : "Nobody yet"}</span>
                    <span className="lbl">None</span>
                  </div>
                ))}
        </main>
        <aside className="lobby-side" aria-label="Lobby">
          <div className="phd"><span>{hosting ? "Lobby code" : "Host a party"}</span></div>
          <CodePanel {...props} onCopied={setCopied} />
          <div className="phd"><span>People</span><span className="lbl mono" style={{ fontWeight: 400 }}>{people.length}</span></div>
          <div className="th" style={PEOPLE_COLS}><span /><span>Name</span><span>Device</span><span /></div>
          {people.map((p) => (
            <div key={p.key} className="person" style={PEOPLE_COLS}>
              <span className="person-dot" style={p.connected ? { background: "var(--ok)" } : { border: "1.5px solid var(--muted)" }}
                title={p.connected ? "Connected" : "Disconnected"} />
              <span style={{ fontWeight: 500, color: p.connected ? "var(--text)" : "var(--muted)" }}>{p.name}</span>
              <span className="lbl">{p.device}</span>
              {p.peer !== null
                ? <button type="button" className="tp" aria-label={`Remove ${p.name}`} title={`Remove ${p.name} from the party`}
                    onClick={() => onRemove(p.peer!)} style={{ width: 26, height: 26 }}><Icon name="close" size={14} /></button>
                : <span />}
            </div>
          ))}
        </aside>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">
          {copied
            ? <span style={{ fontSize: 12, color: copied.startsWith("Couldn't") ? "var(--rec-text)" : "var(--ok)" }}>{copied}</span>
            : view.status === "reconnecting"
              ? <span style={{ fontSize: 12, color: "var(--warn)" }}>Connection lost. Reconnecting…</span>
              : view.status === "unreachable"
                ? <span style={{ fontSize: 12, color: "var(--rec-text)" }}>Can't reach the relay server. Check it in Settings.</span>
                : <span style={{ fontSize: 12, color: "var(--muted)" }}>{!picked ? "✕ No project picked" : !cast ? "" : !cast.characters.length ? "✕ No characters" : !cast.lines.length ? "✕ No lines" : alone ? "" : "Recording with players isn't built yet. Dub alone works."}</span>}
        </div>
        <button type="button" className="btn pri" disabled={!startOk} title={startWhy}
          onClick={() => picked && props.onDubAlone?.(picked)}><Icon name="mic" size={14} />{alone ? "Dub alone" : "Start recording"}</button>
      </footer>
    </>
  );
}
