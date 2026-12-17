import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { ClipboardPort, LocalServerPort, LogLine, ServerPerson, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { Menu } from "../../components/Menu";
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

const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) 96px 48px" };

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
  const [webOn, setWeb] = useState(true);
  useEffect(() => { if (status?.running) setWeb(!!status.web); }, [status?.running, status?.web]);
  useEffect(() => { if (status?.running) setPort(String(status.port)); }, [status?.running, status?.port]);
  // The splitter (DUB-25): the right pane's width.
  const [sideW, setSideW] = useState(500);
  const [asking, setAsking] = useState(false);
  const [menu, setMenu] = useState<{ id: number; x: number; y: number } | null>(null);
  // The log follows new lines while you're at its end (DUB-25).
  const logRef = useRef<HTMLDivElement>(null);
  // Auto-scroll and search under the log (Jakub, 17 Dec 19:58). Scrolling up turns auto-scroll off, back to the end on.
  const [auto, setAuto] = useState(true);
  const [find, setFind] = useState("");
  const onLogScroll = () => {
    const el = logRef.current;
    if (el) setAuto(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
  };
  const toggleAuto = () => {
    const el = logRef.current;
    if (!auto && el) el.scrollTop = el.scrollHeight;
    setAuto(!auto);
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
    if (el && auto) el.scrollTop = el.scrollHeight;
  }, [lines, find, auto]);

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
            {lines.filter((l) => l.text.toLowerCase().includes(find.trim().toLowerCase()))
              .map((l, i) => <div key={i}><span className="lbl">{clock(l.at)}</span> {l.text}</div>)}
          </div>
          <div className="srv-log-bar">
            <span className="srv-log-find">
              <span style={{ position: "absolute", left: 8, top: 7, color: "var(--muted)" }}><Icon name="search" /></span>
              <input className="fld" type="search" aria-label="Search the log" placeholder="Search" value={find}
                onChange={(e) => setFind(e.target.value)} style={{ paddingLeft: 30 }} />
            </span>
            <label className="srv-auto">
              Auto-scroll
              <button type="button" role="switch" aria-checked={auto} aria-label="Auto-scroll" className="switch" onClick={toggleAuto}><span /></button>
            </label>
          </div>
        </section>
        <Splitter label="Resize server panel" axis="x" sign={-1} value={sideW} min={280} max={700} onChange={setSideW} />
        <aside className="srv-side" aria-label="Server" style={{ width: sideW }}>
          <div className="srv-head">
            <span className="srv-title"><Icon name="server" size={20} /><h2 className="srv-h">Server</h2></span>
            <span role="status" className="srv-pill" data-running={running || undefined}>{running ? "Running" : "Stopped"}</span>
            {running
              ? <button type="button" className="btn danger" disabled={busy} onClick={() => (others.length ? setAsking(true) : void stop())}>
                  <Icon name="stop" size={14} />Stop</button>
              : <button type="submit" className="btn pri" disabled={!!err || busy}><Icon name="play" size={14} />Start</button>}
          </div>
          <div className="srv-cards">
            <div role="group" aria-labelledby="srv-addr-h" className="srv-card">
              <span className="srv-card-h" id="srv-addr-h"><Icon name="broadcast" size={16} />Server address</span>
              <span className="srv-url">
                <span className="fld fld-mask mono" data-disabled={running || undefined}>
                  <span className="fld-pre">ws://{here}:</span>
                  <input id="srv-port" aria-label="Port" inputMode="numeric" value={port} disabled={running} spellCheck={false}
                    aria-invalid={!!err || undefined} onChange={(e) => { setPort(e.target.value); setProblem(""); }} />
                </span>
                <button type="button" className="btn srv-copy" aria-label="Copy server address" title="Copy" disabled={!running} onClick={() => void copy(address, "Address copied")}><Icon name="copy" size={14} /></button>
              </span>
            </div>
            <div role="group" aria-labelledby="srv-web" className="srv-card">
              <span className="srv-card-h" id="srv-web"><Icon name="globe" size={16} />Web app</span>
              <span role="radiogroup" aria-labelledby="srv-web" className="seg srv-web-seg">
                {([[true, "Enabled"], [false, "Disabled"]] as const).map(([v, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={webOn === v} disabled={running} onClick={() => setWeb(v)}>{label}</button>
                ))}
              </span>
              <span className="srv-url" data-off={!webOn || undefined}>
                <span className="srv-web-url">
                  <Icon name="external" size={14} />
                  {/* Follows the port above: the web app is on the same one (Jakub, 17 Dec 19:53). */}
                  <input className="fld mono" aria-label="Web app address" readOnly value={webAddress} />
                </span>
                <button type="button" className="btn srv-copy" aria-label="Copy web app address" title="Copy" disabled={!running || !status?.web}
                  onClick={() => void copy(webAddress, "Address copied")}><Icon name="copy" size={14} /></button>
              </span>
            </div>
          </div>
          {err && <span className="err">{err}</span>}
          {problem && <span role="alert" className="err">{problem}</span>}
          <div className="srv-card srv-people">
            <span className="srv-card-h"><Icon name="users" size={16} /><h3 className="srv-h">Connected</h3><span className="count mono" style={{ marginLeft: "auto" }}>{people.length}</span></span>
            <div role="table" aria-label="Connected" className="srv-table">
              <div role="row" className="th" style={PEOPLE_COLS}>
                <span role="columnheader">Name</span><span role="columnheader">Connected for</span><span role="columnheader" />
              </div>
              {people.map((p) => (
                <div key={p.id} role="row" className="person srv-person" style={PEOPLE_COLS}>
                  <span role="cell" className="srv-name">
                    <span className="srv-device"><Icon name={p.device === "browser" ? "browser" : "desktop"} size={18} /></span>
                    <span className="srv-who">
                      <span style={{ fontWeight: 500, color: "var(--text)" }}>{personName(p)}</span>
                      <span className="lbl"><span>{p.device === "browser" ? "Browser" : "Desktop"}</span> <span className="mono">{p.address}</span></span>
                    </span>
                  </span>
                  <span role="cell" className="lbl mono">{since(p.since, now)}</span>
                  <span role="cell" className="srv-end">
                    <span className="person-dot" title={p.role === "connecting" ? "Connecting" : "Connected"}
                      style={p.role === "connecting" ? { background: "var(--warn)" } : { background: "var(--ok)" }} />
                    {/* The host is you: disconnecting would end your own party. */}
                    {p.role !== "host" && <button type="button" className="tp" aria-label={`More for ${p.name || p.address}`} title="More"
                      style={{ width: 26, height: 26 }} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ id: p.id, x: r.right - 200, y: r.bottom + 4 }); }}>
                      <Icon name="more" size={14} /></button>}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {menu && <Menu label="Person" at={menu} onClose={() => setMenu(null)}
            items={[{ label: "Disconnect", icon: "close", danger: true, onSelect: () => void server.disconnect(menu.id).then(refresh) }]} />}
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
