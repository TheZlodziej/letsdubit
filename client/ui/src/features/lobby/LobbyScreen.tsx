import { DeviceIcon } from "../../components/DeviceIcon";
import { useEffect, useState } from "react";
import type { CastCharacter, ClipboardPort, Hosting, LobbyView, CastPart as Part, Profile, Project, ProjectsPort, Script, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { ConnectionStatus, hostConnection } from "../../components/ConnectionStatus";
import { checkRelay, checkWeb, relayMessage, webMessage } from "../profile/rules";
import { browserLink, localUrl, sharedUrl, webAppLink, websiteOf } from "../local-server/address";
import { inParty } from "./inParty";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Select } from "../../components/Select";

interface Props {
  view: LobbyView;
  profile: Profile;
  clipboard: ClipboardPort;
  /** Host a party on this relay. */
  onHost: (relayUrl: string) => void;
  /** Where to host (DUB-22); without it, Online as before. */
  hosting?: Hosting;
  onHosting?: (h: Hosting) => void;
  /** The local server, when this computer can run one. */
  server?: ServerStatus | null;
  onOpenServer?: () => void;
  /** The deployment's Online relay ("" when none). */
  defaultRelay?: () => Promise<string>;
  /** Keeps the Online address (and browser link base) in the profile. */
  onRelay?: (relayUrl: string, webUrl: string) => void;
  onRemove: (peer: number) => void;
  projects?: ProjectsPort;
  /** The project the party is for (picked here or with Host party on its row). */
  project?: string | null;
  onProject?: (id: string) => void;
  /** Dub alone: record every line yourself (DUB-11). */
  onDubAlone?: (project: Project) => void;
  /** The picked project's characters, for the host session (DUB-9). */
  onCast?: (cast: CastCharacter[], project?: string) => void;
  /** Gives a character to someone (DUB-9). */
  onAssign?: (id: string, part: Part) => void;
  /** Closes the hosted lobby; asks first when people are in it (Jakub, 17 Dec 21:27). */
  onClose?: () => void;
  /** Starts recording with the players (DUB-12). */
  onStartRecording?: () => void;
  /** Leaves the party and hosts it again with a new code (DUB-25). */
  onNewCode?: (relayUrl: string) => void;
}

/** A part as a select value, and back. */
const partValue = (p: Part): string => p.kind === "player" ? `player:${p.name}` : p.kind === "nobody" ? "" : p.kind;
const valuePart = (v: string): Part =>
  v.startsWith("player:") ? { kind: "player", name: v.slice(7) } : v === "host" || v === "original" ? { kind: v } : { kind: "nobody" };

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

// A grey device icon by the name, then the dot (Jakub, 17 Dec 20:24: like the Server panel's Connected list).
const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) 16px 30px" };
const CAST_COLS = { gridTemplateColumns: "36px 56px minmax(0, 1.4fr) 60px minmax(0, 1.6fr) minmax(0, 1.2fr)" };


function CodePanel({ view, relay, clipboard, onHost, onCopied, canHost, onNewCode }: Props & { relay: string; canHost: boolean; onCopied: (said: string) => void }) {
  const [asking, setAsking] = useState(false);
  const there = view.players.filter((p) => p.connected).map((p) => p.name);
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
        <button type="button" className="btn pri code-make" disabled={!canHost} onClick={() => onHost(relay)}><Icon name="link" size={14} />Generate a code</button>
      </div>
    );
  }
  if (view.status === "unreachable") {
    return (
      <div className="code-box">
        <span role="alert">Can't reach the relay at {relay}. Check the address above.</span>
        <span><button type="button" className="btn" onClick={() => onHost(relay)}>Try again</button></span>
      </div>
    );
  }
  if (view.status === "closed") {
    return (
      <div className="code-box">
        <span role="alert">This lobby closed.</span>
        <span><button type="button" className="btn pri" onClick={() => onHost(relay)}>Host a new party</button></span>
      </div>
    );
  }
  if (!view.code) {
    return <div className="code-box"><span className="lbl">Getting a code…</span></div>;
  }
  return (
    <div className="code-box">
      <button type="button" id="code" className="mono code" aria-label={`${view.code}, click to copy`} title="Click to copy" onClick={() => copy(view.code!, "Code copied")}>{view.code}</button>
      <span className="code-actions">
        <button type="button" className="btn" aria-label="Copy lobby code" onClick={() => copy(view.code!, "Code copied")}><Icon name="copy" size={14} />Copy code</button>
        {view.joinLink && <button type="button" className="btn" title="A link for players joining from a browser" onClick={() => copy(view.joinLink!, "Link copied")}><Icon name="link" size={14} />Copy browser link</button>}
        {onNewCode && <button type="button" className="btn" onClick={() => (there.length ? setAsking(true) : onNewCode(relay))}><Icon name="redo" size={14} />New code</button>}
      </span>
      {asking && there.length > 0 && (
        <ConfirmDialog title="Make a new code?" yes="Make a new code" no="Cancel"
          onYes={() => { setAsking(false); onNewCode!(relay); }} onNo={() => setAsking(false)}>
          <p style={{ margin: 0 }}>These people will be disconnected:</p>
          <ul className="dialog-list">{there.map((n) => <li key={n}>{n}</li>)}</ul>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** Local (DUB-31): the server holds one lobby, joined with its address instead of a code. */
function LocalPanel({ view, relay, clipboard, onHost, onCopied, canHost, address, link }: Props & {
  relay: string; canHost: boolean; onCopied: (said: string) => void; address: string; link: string | null;
}) {
  const copy = async (text: string, said: string) => {
    try {
      await clipboard.write(text);
      onCopied(said);
    } catch {
      onCopied("Couldn't copy. Select the address and copy it yourself.");
    }
  };
  if (view.status === "idle") {
    return (
      <div className="code-box" data-not-hosting>
        <button type="button" className="btn pri code-make" disabled={!canHost} onClick={() => onHost(relay)}><Icon name="link" size={14} />Open the lobby</button>
      </div>
    );
  }
  const again = (said: string) => (
    <div className="code-box">
      <span role="alert">{said}</span>
      <span><button type="button" className="btn" onClick={() => onHost(relay)}>Try again</button></span>
    </div>
  );
  if (view.status === "taken") return again("This server already has a party.");
  if (view.status === "unreachable") return again("Can't reach the local server.");
  if (view.status === "closed") return again("This lobby closed.");
  if (view.status !== "open" && view.status !== "reconnecting") return <div className="code-box"><span className="lbl">Opening the lobby…</span></div>;
  return (
    <div className="code-box">
      {/* Only the website link to this lobby (Jakub, 17 Dec 20:27); the server's address when there is no website. */}
      <button type="button" className="mono code code-address" aria-label={`${link ?? address}, click to copy`} title="Click to copy"
        onClick={() => copy(link ?? address, link ? "Link copied" : "Address copied")}>{link ?? address}</button>
      <span className="code-actions">
        {link
          ? <button type="button" className="btn" onClick={() => copy(link, "Link copied")}><Icon name="copy" size={14} />Copy link</button>
          : <button type="button" className="btn" onClick={() => copy(address, "Address copied")}><Icon name="copy" size={14} />Copy address</button>}
      </span>
    </div>
  );
}

// Jakub (17 Dec 01:20): Singleplayer, Local, Online.
const MODES: [Hosting, string][] = [["alone", "Singleplayer"], ["local", "Local"], ["online", "Online"]];

/** Online: the relay address (and browser link base), with Use default. */
function OnlineFields({ relay, setRelay, web, setWeb, fallback, locked }: {
  relay: string; setRelay: (v: string) => void; web: string; setWeb: (v: string) => void; fallback: string; locked: boolean;
}) {
  const relayErr = relay.trim() === "" ? null : checkRelay(relay);
  const webErr = checkWeb(web);
  return (
    <>
      <div>
        <label className="ilb" htmlFor="h-relay">Relay server</label>
        <span className="host-field">
          <input id="h-relay" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay} disabled={locked}
            placeholder="wss://dub.example.net/relay" aria-invalid={!!relayErr || undefined} onChange={(e) => setRelay(e.target.value)} />
          {fallback && <button type="button" className="btn" disabled={locked || relay.trim() === fallback} onClick={() => setRelay(fallback)}>Use default</button>}
        </span>
        {relayErr && <span className="err">{relayMessage[relayErr]}</span>}
      </div>
      <div>
        <label className="ilb" htmlFor="h-web">Browser link base</label>
        <input id="h-web" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={web} disabled={locked}
          placeholder="https://dub.example.net" aria-invalid={!!webErr || undefined} onChange={(e) => setWeb(e.target.value)} />
        {webErr && <span className="err">{webMessage[webErr]}</span>}
      </div>
    </>
  );
}

/** H4 Lobby: the cast on the left, the lobby (where to host, code, people) in a right side panel. */
export function LobbyScreen(props: Props) {
  const { view, profile, onRemove, project, onProject, server } = props;
  const mode: Hosting = props.hosting ?? "online";
  const hosting = view.status !== "idle";
  // Someone is in your party: changing where it's hosted would drop them (DUB-22). An empty party is just left (DUB-25).
  const lockedBy = view.status === "closed" || view.status === "unreachable" ? null : inParty(view);
  const locked = !!lockedBy;
  // While a lobby is open its relay and link base stay as they are; close it to change them (Jakub, 18 Dec 03:56).
  const lobbyOpen = hosting && view.status !== "closed" && view.status !== "unreachable";
  const [relay, setRelayField] = useState(profile.relayUrl);
  const [web, setWeb] = useState(profile.webUrl ?? "");
  const [fallback, setFallback] = useState("");
  useEffect(() => {
    let live = true;
    props.defaultRelay?.().then((d) => {
      if (!live) return;
      setFallback(d);
      setRelayField((r) => (r.trim() === "" ? d : r));
    }, () => {});
    return () => { live = false; };
  }, [props.defaultRelay]);
  const setRelay = (v: string) => {
    setRelayField(v);
    // Use default keeps the address at once; typing keeps it when a code is made.
    if (v === fallback && !checkRelay(v)) props.onRelay?.(v, web.trim());
  };
  const onlineOk = relay.trim() !== "" && !checkRelay(relay) && !checkWeb(web);
  const localOn = !!server?.running;
  const website = websiteOf(profile.webUrl ?? "", fallback || profile.relayUrl);
  const target = mode === "local" ? (localOn ? localUrl(server!) : "") : relay.trim();
  const canHost = mode === "local" ? localOn : onlineOk;
  const host = (url: string) => {
    if (mode === "online" && (url !== profile.relayUrl || web.trim() !== (profile.webUrl ?? ""))) props.onRelay?.(url, web.trim().replace(/\/+$/, ""));
    props.onHost(url);
  };
  // With nobody else here, starting means dubbing alone (Jakub, 16 Dec).
  const alone = view.players.length === 0;
  const ready = useReady(props.projects);
  const picked = ready?.find((p) => p.id === project) ?? null;
  const cast = useCast(props.projects, picked?.id ?? null);
  const pickedId = picked?.id;
  // The host session learns the characters, with their line counts (DUB-9).
  const onCast = props.onCast;
  useEffect(() => {
    if (!cast || !onCast) return;
    onCast(cast.characters.map((c) => ({ id: c.id, name: c.name, colour: c.colour, lines: cast.lines.filter((l) => l.character === c.id).length })), pickedId);
  }, [cast, onCast, pickedId]);
  // Clips sent to a character's player (DUB-10): nothing for the host's own or the original voice.
  const clipsSent = (id: string): string => {
    const c = view.cast?.find((x) => x.id === id);
    if (!c || c.part.kind !== "player" || !c.clips) return "";
    if (c.clips.failed) return `${c.clips.failed} failed`;
    return c.clips.sent === 0 ? "None" : c.clips.sent >= c.clips.total ? "All" : `${c.clips.sent} / ${c.clips.total}`;
  };
  const partOf = (id: string): Part => view.cast?.find((c) => c.id === id)?.part ?? { kind: "nobody" };
  const choosing = !alone && !!props.onAssign;
  const unplayed = cast ? cast.characters.filter((c) => partOf(c.id).kind === "nobody").length : 0;
  // Dubbing alone works (DUB-11); recording with players comes later.
  // With players (DUB-12): every character needs a part and every player all their clips.
  const clipsIn = !!cast && cast.characters.every((c) => { const x = view.cast?.find((y) => y.id === c.id); return x?.part.kind !== "player" || !x.clips || x.clips.sent >= x.clips.total; });
  const partyWhy = !picked ? "Pick a project first" : !cast ? "" : !cast.lines.length ? "Find or add lines first" : unplayed ? "Give every character a part first" : !clipsIn ? "Waiting for clips to reach the players" : undefined;
  const startWhy = !alone ? (props.onStartRecording ? partyWhy : "Recording with players isn't built yet") : !picked ? "Pick a project first" : !cast ? undefined : !cast.lines.length ? "Find or add lines first" : undefined;
  const startOk = alone ? !!picked && !!cast && cast.lines.length > 0 && !!props.onDubAlone : !!props.onStartRecording && partyWhy === undefined;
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
              ? <Select id="proj" style={{ width: 260 }} value={picked?.id ?? ""} placeholder="Pick a project" onChange={(v) => onProject?.(v)}
                  options={ready.map((p) => ({ value: p.id, label: p.name }))} />
              : <Select id="proj" style={{ width: 260 }} value="" placeholder="No projects yet" options={[]} onChange={() => {}} disabled />}
          </div>
          <div className="th" style={CAST_COLS}><span className="c-num">#</span><span className="c-mid">Colour</span><span>Character</span><span className="c-num">Lines</span><span>Played by</span><span className="c-mid">Clips sent</span></div>
          {!picked
            ? <div className="empty"><span>Pick a project to see its characters here.</span></div>
            : cast && cast.characters.length === 0
              ? <div className="empty"><span>{picked.name} has no characters. Add them in the line editor (Projects, then Edit).</span></div>
              : cast?.characters.map((c, i) => (
                  <div key={c.id} className="person" style={CAST_COLS} data-character={c.name}>
                    <span className="lbl mono c-num">{i + 1}</span>
                    <span className="c-mid" style={{ width: 14, height: 14, background: c.colour }} aria-label={`Colour ${c.colour}`} />
                    <span style={{ fontWeight: 500, color: "var(--text)" }}>{c.name}</span>
                    <span className="mono c-num">{cast.lines.filter((l) => l.character === c.id).length}</span>
                    {choosing
                      ? <Select label={`${c.name} played by`} value={partValue(partOf(c.id))} onChange={(v) => props.onAssign!(c.id, valuePart(v))}
                          options={[{ value: "", label: "Choose a player" }, { value: "host", label: `${profile.name} (you)` },
                            ...view.players.map((p) => ({ value: `player:${p.name}`, label: p.name })), { value: "original", label: "Keep original voice" }]} />
                      : <span className="lbl">{alone ? "You" : "Nobody yet"}</span>}
                    <span className={clipsSent(c.id).endsWith("failed") ? "err c-mid" : "lbl c-mid"}>{clipsSent(c.id)}</span>
                  </div>
                ))}
        </main>
        <aside className="lobby-side" aria-label="Lobby">
          <div className="phd">
            <span>{!hosting ? "Host a party" : mode === "local" ? "Lobby" : "Lobby code"}</span>
            {/* Only through a relay (Jakub, 17 Dec 21:26). */}
            {mode === "online" && hosting && <ConnectionStatus connection={hostConnection(view)} />}
          </div>
          <div className="host-where">
              {props.onHosting && (
                <span role="radiogroup" aria-label="Where to host" className="seg">
                  {MODES.map(([id, label]) => (
                    // Changing it with people in the party asks first (Jakub, 17 Dec 21:27).
                    <button key={id} type="button" role="radio" aria-checked={id === mode} onClick={() => props.onHosting!(id)}>{label}</button>
                  ))}
                </span>
              )}
              {mode === "local" && !localOn && props.onOpenServer
                && <button type="button" className="btn code-make" onClick={props.onOpenServer}><Icon name="server" size={14} />Open Local server</button>}
              {mode === "online" && <OnlineFields relay={relay} setRelay={setRelay} web={web} setWeb={setWeb} fallback={fallback} locked={locked || lobbyOpen} />}
          </div>
          {mode === "online" && <CodePanel {...props} onHost={host} relay={target} canHost={canHost} onCopied={setCopied} />}
          {mode === "local" && (localOn || hosting) && (
            <LocalPanel {...props} onHost={host} relay={target} canHost={canHost} onCopied={setCopied}
              address={server ? sharedUrl(server) : ""}
              link={!server ? null : server.web ? webAppLink(server) : website ? browserLink(website, sharedUrl(server)) : null} />
          )}
          <div className="phd"><span>People</span><span className="count mono">{people.length}</span></div>
          <div className="th" style={PEOPLE_COLS}><span>Name</span><span className="c-mid" /><span /></div>
          {people.map((p) => (
            <div key={p.key} className="person" style={PEOPLE_COLS}>
              <span className="srv-name">
                <DeviceIcon device={p.device} />
                <span style={{ fontWeight: 500, color: p.connected ? "var(--text)" : "var(--muted)" }}>{p.name}</span>
              </span>
              <span className="person-dot c-mid" style={p.connected ? { background: "var(--ok)" } : { border: "1.5px solid var(--muted)" }}
                title={p.connected ? "Connected" : "Disconnected"} />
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
                ? <span style={{ fontSize: 12, color: "var(--rec-text)" }}>Can't reach the relay server. Check its address.</span>
                : <span style={{ fontSize: 12, color: "var(--muted)" }}>{!picked ? "✕ No project picked" : !cast ? "" : !cast.characters.length ? "✕ No characters" : !cast.lines.length ? "✕ No lines" : alone ? "" : !choosing ? "Recording with players isn't built yet. Dub alone works." : null}
                    {choosing && cast && cast.characters.length > 0 && (unplayed
                      ? <><span aria-hidden="true">✕ </span><span>{unplayed === 1 ? "1 character without a player" : `${unplayed} characters without a player`}</span></>
                      : <><span aria-hidden="true" style={{ color: "var(--ok)" }}>✓ </span><span>Everyone has a part</span></>)}</span>}
        </div>
        {hosting && props.onClose && <button type="button" className="btn" onClick={props.onClose}>Close lobby</button>}
        <button type="button" className="btn pri" disabled={!startOk} title={startWhy}
          onClick={() => { if (!picked) return; if (alone) props.onDubAlone?.(picked); else props.onStartRecording?.(); }}>Start recording</button>
      </footer>
    </>
  );
}
