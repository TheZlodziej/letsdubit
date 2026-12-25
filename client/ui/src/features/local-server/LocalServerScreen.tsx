import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ClipboardPort, LocalServerPort, LogLine, ServerPerson, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { Menu } from "../../components/Menu";
import { DeviceIcon } from "../../components/DeviceIcon";
import { CopyValue } from "../../components/CopyValue";
import { SearchField } from "../../components/Field";
import { Status } from "../../components/Status";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { Switch } from "../../components/Switch";
import { peopleList } from "../../components/peopleList";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import { Splitter } from "../editor/Splitter";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { sharedUrl, webAppUrl } from "./address";

/** How often the tab asks the server who is connected and what it logged. */
const POLL_MS = 1500;

/** The local server's state, asked for now and every POLL_MS while `on`. */
export function useServer(server: LocalServerPort | undefined, on: boolean): [ServerStatus | null, (s: ServerStatus) => void, () => void] {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const refresh = useCallback(() => { server?.status().then(setStatus, () => {}); }, [server]);
  // Once when the app opens too: a reloaded window finds a server that runs already.
  useEffect(refresh, [refresh]);
  useEffect(() => {
    if (!on) return;
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [on, refresh]);
  return [status, setStatus, refresh];
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour12: false });
const logText = (lines: LogLine[]) => lines.map((l) => `${clock(l.at)} ${l.text}`).join("\n");

function since(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

const personName = (p: ServerPerson) => (p.role === "connecting" ? "Connecting…" : p.role === "host" ? `${p.name} (host)` : p.name);

// The status and the ⋮ in columns of their own, so every status lines up (Jakub, 17 Dec 21:09).
const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) 100px 16px 28px" };

/** H7 Local server (DUB-22, redesigned in DUB-25), there while the server runs (DUB-50): the log fills the main pane; status, address, Stop and who is connected on the right. */
export function LocalServerScreen({ server, clipboard, status, refresh, losesTakes, plays, onStop }: {
  server: LocalServerPort; clipboard: ClipboardPort; status: ServerStatus; refresh: () => void;
  /** Its party has a game that isn't exported: Stop asks first (DUB-121). */
  losesTakes?: boolean;
  /** Whether a player has a character in the party. */
  plays?: (name: string) => boolean;
  /** Stops the server and closes its lobby (DUB-50). */
  onStop: () => Promise<void>;
}) {
  // The splitter (DUB-25): the right pane's width.
  const [sideW, setSideW] = useState(420);
  const [asking, setAsking] = useState(false);
  // Who Disconnect was pressed for (DUB-138), looked up each time, as they may rename or leave while it asks.
  const [removing, setRemoving] = useState<number | null>(null);
  const leaver = status.people.find((p) => p.id === removing);
  const disconnect = (id: number) => void server.disconnect(id).then(refresh);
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
  const [busy, setBusy] = useState(false);
  const [note, setNote, noteBad] = useNote();
  const [lines, setLines] = useState<LogLine[]>([]);
  const [now, setNow] = useState(Date.now());
  const said = (text: string, problem?: boolean) => setNote(text, problem ? PROBLEM_MS : undefined);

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

  async function stop() {
    setBusy(true);
    try { await onStop(); } finally { setBusy(false); }
  }

  const copy = async (text: string, said: string) => {
    try { await clipboard.write(text); setNote(said); } catch { setNote("Couldn't copy. Select it and copy it yourself.", PROBLEM_MS); }
  };

  const people = status.people;
  // Everyone but you: Stop asks first when there is someone (DUB-25).
  const others = people.filter((p) => p.role !== "host").map((p) => p.name || p.address);
  // The address players type: this computer's, then the port (DUB-25).
  const address = sharedUrl(status);
  const webAddress = webAppUrl(status);
  return (
    <div className="form-page">
      <h1 className="sr">Local server</h1>
      <div className="panes srv">
        <section aria-labelledby="srv-log" className="card srv-main">
          <div className="phd srv-log-h">
            <h2 id="srv-log">Log</h2>
            <button type="button" className="btn" onClick={() => void copy(logText(lines), "Logs copied")}><Icon name="copy" />Copy logs</button>
            <button type="button" className="btn" onClick={() => void server.clearLogs().then(() => setLines([]))}><Icon name="trash" />Clear</button>
          </div>
          <div ref={logRef} role="log" aria-label="Server log" className="srv-log mono" onScroll={onLogScroll}>
            {lines.filter((l) => l.text.toLowerCase().includes(find.trim().toLowerCase()))
              .map((l, i) => <div key={i}><span className="srv-at">{clock(l.at)}</span> {l.text}</div>)}
          </div>
          <div className="srv-log-bar">
            <SearchField label="Search the log" value={find} onChange={setFind} />
            <Switch label="Auto-scroll" on={auto} onChange={toggleAuto} />
          </div>
        </section>
        <Splitter label="Resize server panel" axis="x" sign={-1} value={sideW} min={320} max={700} onChange={setSideW} />
        <aside className="card srv-side" aria-label="Server" style={{ width: sideW }}>
          <div className="srv-top">
            <div className="srv-state">
              <h2 className="h2">Server</h2>
              <Status is="running" live />
              <button type="button" className="btn danger" disabled={busy} onClick={() => (others.length || losesTakes ? setAsking(true) : void stop())}><Icon name="stop" />Stop</button>
            </div>
            <div>
              <span className="ilb">Websocket address</span>
              <CopyValue label="Websocket address" copyLabel="websocket address" text={address} clipboard={clipboard} note={said} said="Address copied" />
            </div>
            {status.web && (
              <div>
                <span className="ilb">Website address</span>
                <CopyValue label="Website address" copyLabel="website address" text={webAddress} clipboard={clipboard} note={said} said="Address copied" />
              </div>
            )}
          </div>
          <div className="phd people-h"><h2>Connected</h2><span className="count">{people.length}</span></div>
          <div role="table" aria-label="Connected">
            <div role="row" className="th" style={PEOPLE_COLS}>
              <span role="columnheader">Name</span><span role="columnheader" className="c-mid">Connected for</span><span role="columnheader" /><span role="columnheader" />
            </div>
            {people.map((p) => (
              <div key={p.id} role="row" className="tr" style={PEOPLE_COLS}>
                <span role="cell" className="cell-name">
                  <DeviceIcon device={p.device} />
                  <span className="col">
                    <span className="b cut">{personName(p)}</span>
                    <span className="count">{p.address}</span>
                  </span>
                </span>
                <span role="cell" className="mono c-mid">{since(p.since, now)}</span>
                <span role="cell" className="row"><Status is={p.role === "connecting" ? "connecting" : "connected"} iconOnly /></span>
                <span role="cell" className="row">
                  {/* The host is you: disconnecting would end your own party. */}
                  {p.role !== "host" && <button type="button" className="tp" aria-label={`More for ${p.name || p.address}`} title="More"
                    onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ id: p.id, x: r.right - 210, y: r.bottom + 4 }); }}>
                    <Icon name="more" /></button>}
                </span>
              </div>
            ))}
          </div>
          {menu && <Menu label="Person" at={menu} onClose={() => setMenu(null)}
            items={[{ label: "Disconnect", icon: "person-remove", danger: true, 
              // Someone who hasn't joined loses nothing, so only a player is asked about.
              onSelect: () => (people.find((p) => p.id === menu.id)?.role === "player" ? setRemoving(menu.id) : disconnect(menu.id)) }]} />}
        </aside>
      </div>
      {asking && (others.length > 0 || losesTakes) && (
        <ConfirmDialog kind="warn" title="Stop the server?" yes="Stop the server" no="Cancel"
          onYes={() => { setAsking(false); void stop(); }} onNo={() => setAsking(false)}>
          {others.length > 0 && <>These people will be disconnected: {peopleList(others)}{losesTakes && ". "}</>}
          {losesTakes && "The game's takes are lost."}
        </ConfirmDialog>
      )}
      {leaver && (
        <ConfirmDialog kind="warn" title={["Disconnect ", leaver.name, "?"]} yes="Disconnect player" no="Cancel"
          onNo={() => setRemoving(null)} onYes={() => { setRemoving(null); disconnect(leaver.id); }}>
          {leaver.name} will have to join again to come back.
          {plays?.(leaver.name) && ` ${leaver.name}'s characters go back to the original voice.`}
        </ConfirmDialog>
      )}
      <StatusBar messages={[...errors(noteBad ? note : ""), !noteBad && message("ok", note)]} />
    </div>
  );
}
