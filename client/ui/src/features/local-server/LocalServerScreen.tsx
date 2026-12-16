import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { ClipboardPort, LocalServerPort, LogLine, ServerPerson, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { PROBLEM_MS, useNote } from "../../components/useNote";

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

function Section({ id, title, children, aside }: { id: string; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="srv-sec">
      <div className="phd"><h2 id={id} className="srv-h">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1.4fr) 90px minmax(0, 1fr) 90px 120px" };

/** H7 Local server (DUB-22): start it on a port, share its addresses, see and disconnect people, read its log. */
export function LocalServerScreen({ server, clipboard, status, setStatus, refresh, partyOn }: {
  server: LocalServerPort; clipboard: ClipboardPort;
  status: ServerStatus | null; setStatus: (s: ServerStatus) => void; refresh: () => void;
  /** Your party runs on this server: Stop would end it. */
  partyOn: boolean;
}) {
  const [port, setPort] = useState("7777");
  useEffect(() => { if (status?.running) setPort(String(status.port)); }, [status?.running, status?.port]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useNote();
  const [showLog, setShowLog] = useState(false);
  const [lines, setLines] = useState<LogLine[]>([]);
  const [now, setNow] = useState(Date.now());
  const err = portError(port);
  const running = !!status?.running;

  useEffect(() => {
    if (!showLog) return;
    const load = () => { server.logs().then(setLines, () => {}); setNow(Date.now()); };
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [showLog, server]);
  useEffect(() => { setNow(Date.now()); }, [status]);

  async function start(e: FormEvent) {
    e.preventDefault();
    if (err || busy || running) return;
    setBusy(true);
    setProblem("");
    try {
      setStatus(await server.start(Number(port)));
    } catch (x) {
      setProblem(String(x));
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    try { await server.stop(); } finally { setBusy(false); refresh(); }
  }

  const copy = async (text: string, said: string) => {
    try { await clipboard.write(text); setNote(said); } catch { setNote("Couldn't copy", PROBLEM_MS); }
  };

  const people = status?.running ? status.people : [];
  return (
    <form className="form-page" aria-labelledby="srv-title" onSubmit={start}>
      <h1 id="srv-title" className="phd">Local server</h1>
      <div className="srv-page">
        <Section id="srv-server" title="Server">
          <div className="srv-row">
            <div>
              <label className="ilb" htmlFor="srv-port">Port</label>
              <input id="srv-port" className="fld mono" inputMode="numeric" style={{ width: 100 }} value={port} disabled={running}
                aria-invalid={!!err || undefined} onChange={(e) => { setPort(e.target.value); setProblem(""); }} />
            </div>
            {running
              ? <button type="button" className="btn" disabled={busy || partyOn} title={partyOn ? "End your party first" : undefined} onClick={() => void stop()}>
                  <Icon name="close" size={14} />Stop</button>
              : <button type="submit" className="btn pri" disabled={!!err || busy}><Icon name="play" size={14} />Start</button>}
            <span className="srv-state" data-running={running || undefined}>
              <span className="sb-dot" style={{ background: running ? "var(--ok)" : "var(--muted)" }} />
              {running ? `Running on port ${status!.port}` : "Stopped"}
            </span>
          </div>
          {err && <span className="err">{err}</span>}
          {problem && <span role="alert" className="err">{problem}</span>}
          {running && status!.ipv6Off && <span className="lbl">IPv6 is off on this computer, so only IPv4 addresses work.</span>}
          <span className="lbl">Players on other computers type one of the addresses below. The first time, allow the app through your firewall.</span>
        </Section>
        <Section id="srv-addr" title="Addresses to share">
          {!running
            ? <div className="empty"><span>Start the server to see its addresses.</span></div>
            : status!.addresses.length === 0
              ? <div className="empty"><span>This computer isn't on a network. Players on this computer can use ws://127.0.0.1:{status!.port}</span></div>
              : status!.addresses.map((a) => (
                  <div key={a} className="person srv-addr">
                    <span className="mono">{a}</span>
                    <button type="button" className="btn" aria-label={`Copy ${a}`} onClick={() => void copy(a, "Address copied")}><Icon name="copy" size={14} />Copy</button>
                  </div>
                ))}
        </Section>
        <Section id="srv-people" title="Connected" aside={<span className="lbl mono" style={{ fontWeight: 400 }}>{people.length}</span>}>
          <div role="table" aria-label="Connected">
            <div role="row" className="th" style={PEOPLE_COLS}>
              <span role="columnheader">Name</span><span role="columnheader">Device</span><span role="columnheader">Address</span><span role="columnheader">Connected for</span><span />
            </div>
            {people.length === 0
              ? <div className="empty"><span>{running ? "Nobody is connected yet." : "The server is stopped."}</span></div>
              : people.map((p) => (
                  <div key={p.id} role="row" className="person" style={PEOPLE_COLS}>
                    <span role="cell" style={{ fontWeight: 500, color: "var(--text)" }}>{personName(p)}</span>
                    <span role="cell" className="lbl">{p.device === "browser" ? "Browser" : "Desktop"}</span>
                    <span role="cell" className="mono">{p.address}</span>
                    <span role="cell" className="lbl mono">{since(p.since, now)}</span>
                    <span role="cell" style={{ textAlign: "right" }}>
                      {/* The host is you: disconnecting would end your own party. */}
                      {p.role !== "host" && <button type="button" className="btn" aria-label={`Disconnect ${p.name || p.address}`}
                        onClick={() => void server.disconnect(p.id).then(refresh)}>Disconnect</button>}
                    </span>
                  </div>
                ))}
          </div>
        </Section>
        <Section id="srv-log" title="Log" aside={
          <button type="button" className="btn" aria-expanded={showLog} onClick={() => setShowLog(!showLog)}>{showLog ? "Hide logs" : "Show logs"}</button>}>
          {showLog && (
            <>
              <div role="log" aria-label="Server log" className="srv-log mono">
                {lines.length === 0 ? <span className="lbl">Nothing logged yet.</span> : lines.map((l, i) => (
                  <div key={i}><span className="lbl">{clock(l.at)}</span> {l.text}</div>
                ))}
              </div>
              <div className="srv-row" style={{ padding: "8px 12px" }}>
                <button type="button" className="btn" onClick={() => void copy(logText(lines), "Logs copied")}><Icon name="copy" size={14} />Copy logs</button>
                <button type="button" className="btn" onClick={() => void server.clearLogs().then(() => setLines([]))}><Icon name="trash" size={14} />Clear</button>
              </div>
            </>
          )}
        </Section>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">{note}</div>
      </footer>
    </form>
  );
}
