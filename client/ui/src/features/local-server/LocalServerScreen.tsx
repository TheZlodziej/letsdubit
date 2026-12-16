import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { ClipboardPort, LocalServerPort, LogLine, ServerPerson, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import { Splitter } from "../editor/Splitter";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { ALL, ifaceError, localUrl } from "./address";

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

const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) 64px 30px" };

/** H7 Local server (DUB-22, redesigned in DUB-25): the log fills the main pane; status, settings, Start or Stop, addresses and who is connected on the right. */
export function LocalServerScreen({ server, clipboard, status, setStatus, refresh, onStopping, onStarted }: {
  server: LocalServerPort; clipboard: ClipboardPort;
  status: ServerStatus | null; setStatus: (s: ServerStatus) => void; refresh: () => void;
  /** Before stopping: leave an empty party on it (DUB-25). */
  onStopping?: () => Promise<void>;
  /** The server started (DUB-25: a code is made on it). */
  onStarted?: (s: ServerStatus) => void;
}) {
  const [port, setPort] = useState("7777");
  const [iface, setIface] = useState(ALL);
  useEffect(() => { if (status?.running) setPort(String(status.port)); }, [status?.running, status?.port]);
  useEffect(() => { if (status?.running && status.iface) setIface(status.iface); }, [status?.running, status?.iface]);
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
  const ifaceErr = ifaceError(iface);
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
    if (err || ifaceErr || busy || running) return;
    setBusy(true);
    setProblem("");
    try {
      const s = await server.start(Number(port), iface.trim().replace(/^\[(.*)\]$/, "$1"));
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
  const addresses = running ? (status!.addresses.length ? status!.addresses : [localUrl(status!)]) : [];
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
              <span className="srv-icon" style={{ color: running ? "var(--ok)" : "var(--muted)" }}><Icon name={running ? "server-on" : "server-off"} size={16} /></span>
              {running ? "Running" : "Stopped"}
            </span>
            <div className="srv-fields">
              <div>
                <label className="ilb" htmlFor="srv-iface">Interface</label>
                <input id="srv-iface" className="fld mono" value={iface} disabled={running} spellCheck={false}
                  aria-invalid={!!ifaceErr || undefined} onChange={(e) => { setIface(e.target.value); setProblem(""); }} />
              </div>
              <div>
                <label className="ilb" htmlFor="srv-port">Port</label>
                <input id="srv-port" className="fld mono" inputMode="numeric" value={port} disabled={running}
                  aria-invalid={!!err || undefined} onChange={(e) => { setPort(e.target.value); setProblem(""); }} />
              </div>
            </div>
            {ifaceErr && <span className="err">{ifaceErr}</span>}
            {err && <span className="err">{err}</span>}
            {problem && <span role="alert" className="err">{problem}</span>}
            {running
              ? <button type="button" className="btn danger srv-go" disabled={busy} onClick={() => (others.length ? setAsking(true) : void stop())}>
                  <Icon name="close" size={14} />Stop</button>
              : <button type="submit" className="btn pri srv-go" disabled={!!err || !!ifaceErr || busy}><Icon name="play" size={14} />Start</button>}
            {addresses.map((a) => (
              <span key={a} className="srv-url">
                <input className="fld mono" readOnly value={a} aria-label="Server address" />
                <button type="button" className="btn" aria-label={`Copy ${a}`} onClick={() => void copy(a, "Address copied")}><Icon name="copy" size={14} />Copy</button>
              </span>
            ))}
          </div>
          <div className="phd"><span>Connected</span><span className="lbl mono" style={{ fontWeight: 400 }}>{people.length}</span></div>
          <div role="table" aria-label="Connected">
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
