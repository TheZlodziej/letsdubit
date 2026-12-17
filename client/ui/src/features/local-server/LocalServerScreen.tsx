import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { ClipboardPort, LocalServerPort, LogLine, ServerPerson, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import { Splitter } from "../editor/Splitter";
import { ConfirmDialog } from "../../components/ConfirmDialog";

/** How often the tab asks the server who is connected and what it logged. */
const POLL_MS = 1500;

/** The local server's state, asked for now and every POLL_MS while `on`. */
export function useServer(server: LocalServerPort | undefined, on: boolean): [ServerStatus | null, (s: ServerStatus) => void, () => void] {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const refresh = useCallback(() => { server?.status().then(setStatus, () => {}); }, [server]);
  useEffect(() => {
    if (!on) return;
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [on, refresh]);
  return [status, setStatus, refresh];
}

export function portError(raw: string): string | null {
  const n = Number(raw);
  return /^\d+$/.test(raw.trim()) && n >= 1024 && n <= 65535 ? null : "Use a port from 1024 to 65535";
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour12: false });
const logText = (lines: LogLine[]) => lines.map((l) => `${clock(l.at)} ${l.text}`).join("\n");

function since(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

const personName = (p: ServerPerson) => (p.role === "connecting" ? "Connecting…" : p.role === "host" ? `${p.name} (host)` : p.name);

const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) 96px 30px" };

/** H7 Local server (DUB-22, redesigned in DUB-25): the log fills the main pane; status, settings, Start or Stop, addresses and who is connected on the right. */
export function LocalServerScreen({ server, clipboard, status, setStatus, refresh, onStopping, onStarted }: {
  server: LocalServerPort; clipboard: ClipboardPort;
  status: ServerStatus | null; setStatus: (s: ServerStatus) => void; refresh: () => void;
  /** Before stopping: leave an empty party on it (DUB-25). */
  onStopping?: () => Promise<void>;
  /** The server started (DUB-25: a code is made on it). */
  onStarted?: (s: ServerStatus) => void;
}) {
  const [port, setPort] = useState("6767");
  // The web app over self-signed https on the same port (Jakub, 17 Dec 16:55).
  const [webOn, setWeb] = useState(false);
  useEffect(() => { if (status?.running) setWeb(!!status.web); }, [status?.running, status?.web]);
  useEffect(() => { if (status?.running) setPort(String(status.port)); }, [status?.running, status?.port]);
  // The splitter (DUB-25): the right pane's width.
  const [sideW, setSideW] = useState(380);
  const [asking, setAsking] = useState(false);
  // The log follows new lines while you're at its end (DUB-25).
  const logRef = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const onLogScroll = () => {
    const el = logRef.current;
    if (el) follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useNote();
  const [lines, setLines] = useState<LogLine[]>([]);
  const [now, setNow] = useState(Date.now());
  const err = portError(port);
  const running = !!status?.running;

  useEffect(() => {
    const load = () => { server.logs().then(setLines, () => {}); setNow(Date.now()); };
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [server]);
  useEffect(() => { setNow(Date.now()); }, [status]);
  useLayoutEffect(() => {
    const el = logRef.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [lines]);

  async function start(e: FormEvent) {
    e.preventDefault();
    if (err || busy || running) return;
    setBusy(true);
    setProblem("");
    try {
      const s = await server.start(Number(port), webOn);
      setStatus(s);
      onStarted?.(s);
    } catch (x) {
      setProblem(String(x));
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    try { await onStopping?.(); await server.stop(); } finally { setBusy(false); refresh(); }
  }

  const copy = async (text: string, said: string) => {
    try { await clipboard.write(text); setNote(said); } catch { setNote("Couldn't copy", PROBLEM_MS); }
  };

  const people = status?.running ? status.people : [];
  // Everyone but you: Stop asks first when there is someone (DUB-25).
  const others = people.filter((p) => p.role !== "host").map((p) => p.name || p.address);
  // The address players type: this computer's, then the port (DUB-25).
  const here = status?.here ?? "127.0.0.1";
  const address = `ws://${here}:${running ? status!.port : port}`;
  const webAddress = `https://${here}:${running ? status!.port : port}`;
  return (
    <form className="form-page" aria-labelledby="srv-title" onSubmit={start}>
      <h1 id="srv-title" className="phd">Local server</h1>
      <div className="srv-grid">
        <section aria-labelledby="srv-log" className="srv-main">
          <div className="phd">
            <h2 id="srv-log" className="srv-h">Log</h2>
            <span style={{ display: "flex", gap: 6 }}>
              <button type="button" className="btn" onClick={() => void copy(logText(lines), "Logs copied")}><Icon name="copy" size={14} />Copy logs</button>
              <button type="button" className="btn" onClick={() => void server.clearLogs().then(() => setLines([]))}><Icon name="trash" size={14} />Clear</button>
            </span>
          </div>
          <div ref={logRef} role="log" aria-label="Server log" className="srv-log mono" onScroll={onLogScroll}>
            {lines.map((l, i) => <div key={i}><span className="lbl">{clock(l.at)}</span> {l.text}</div>)}
          </div>
        </section>
        <Splitter label="Resize server panel" axis="x" sign={-1} value={sideW} min={280} max={700} onChange={setSideW} />
        <aside className="srv-side" aria-label="Server" style={{ width: sideW }}>
          <div className="srv-top">
            <span role="status" className="srv-state" data-running={running || undefined}>
              <span className="srv-icon" style={{ color: running ? "var(--ok)" : "var(--muted)" }}><Icon name={running ? "running" : "stopped"} size={16} /></span>
              {running ? "Running" : "Stopped"}
            </span>
            <div>
              <label className="ilb" htmlFor="srv-port">Server address</label>
              <span className="srv-url">
                <span className="fld fld-mask mono" data-disabled={running || undefined}>
                  <span className="fld-pre">ws://{here}:</span>
                  <input id="srv-port" aria-label="Port" inputMode="numeric" value={port} disabled={running} spellCheck={false}
                    aria-invalid={!!err || undefined} onChange={(e) => { setPort(e.target.value); setProblem(""); }} />
                </span>
                <button type="button" className="btn" aria-label="Copy server address" disabled={!running} onClick={() => void copy(address, "Address copied")}><Icon name="copy" size={14} />Copy</button>
              </span>
            </div>
            <span className="srv-web">
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--text-2)", cursor: running ? "default" : "pointer" }}>
                <button type="button" role="switch" aria-checked={webOn} aria-label="Web app" disabled={running} onClick={() => setWeb(!webOn)}
                  style={{ position: "relative", width: 30, height: 18, padding: 0, borderRadius: 9, cursor: "inherit", opacity: running ? 0.6 : 1,
                    border: `1px solid ${webOn ? "var(--primary)" : "var(--line-strong)"}`, background: webOn ? "var(--primary)" : "var(--sunken)" }}>
                  <span style={{ position: "absolute", top: 2, left: webOn ? 14 : 2, width: 12, height: 12, borderRadius: "50%", background: webOn ? "var(--on-primary)" : "var(--text-2)" }} />
                </button>
                Web app
              </label>
              {running && status?.web && (
                <span className="srv-url">
                  <span className="fld mono" style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center" }}>{webAddress}</span>
                  <button type="button" className="btn" aria-label="Copy web app address" onClick={() => void copy(webAddress, "Address copied")}><Icon name="copy" size={14} />Copy</button>
                </span>
              )}
            </span>
            {err && <span className="err">{err}</span>}
            {problem && <span role="alert" className="err">{problem}</span>}
            {running
              ? <button type="button" className="btn danger srv-go" disabled={busy} onClick={() => (others.length ? setAsking(true) : void stop())}>
                  <Icon name="close" size={14} />Stop</button>
              : <button type="submit" className="btn pri srv-go" disabled={!!err || busy}><Icon name="play" size={14} />Start</button>}
          </div>
          <div className="phd"><span>Connected</span><span className="lbl mono" style={{ fontWeight: 400 }}>{people.length}</span></div>
          <div role="table" aria-label="Connected">
            <div role="row" className="th" style={PEOPLE_COLS}>
              <span role="columnheader">Name</span><span role="columnheader">Connected for</span><span role="columnheader" />
            </div>
            {people.map((p) => (
              <div key={p.id} role="row" className="person srv-person" style={PEOPLE_COLS}>
                <span role="cell" className="srv-who">
                  <span style={{ fontWeight: 500, color: "var(--text)" }}>{personName(p)}</span>
                  <span className="lbl"><span>{p.device === "browser" ? "Browser" : "Desktop"}</span> <span className="mono">{p.address}</span></span>
                </span>
                <span role="cell" className="lbl mono">{since(p.since, now)}</span>
                <span role="cell">
                  {/* The host is you: disconnecting would end your own party. */}
                  {p.role !== "host" && <button type="button" className="tp" aria-label={`Disconnect ${p.name || p.address}`} title="Disconnect"
                    style={{ width: 26, height: 26 }} onClick={() => void server.disconnect(p.id).then(refresh)}><Icon name="close" size={14} /></button>}
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>
      {asking && others.length > 0 && (
        <ConfirmDialog title="Stop the server?" yes="Stop the server" no="Cancel"
          onYes={() => { setAsking(false); void stop(); }} onNo={() => setAsking(false)}>
          <p style={{ margin: 0 }}>These people will be disconnected:</p>
          <ul className="dialog-list">{others.map((n) => <li key={n}>{n}</li>)}</ul>
        </ConfirmDialog>
      )}
      <footer className="footer">
        <div role="status" className="footer-status">{note}</div>
      </footer>
    </form>
  );
}
