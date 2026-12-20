import { DeviceIcon } from "../../components/DeviceIcon";
import { useEffect, useState } from "react";
import type { CastCharacter, ClipboardPort, ClipCount, LobbyView, NameError, CastPart as Part, Project, ProjectsPort, Script, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { ProjectUpdate } from "../../components/ProjectUpdate";
import { Notices, errorItems } from "../../components/Notices";
import { ConnectionStatus, hostConnection } from "../../components/ConnectionStatus";
import { sharedUrl, webAppLink, webAppUrl } from "../local-server/address";
import { Select } from "../../components/Select";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { NameField } from "../play/NameField";
import { MicField } from "../player/MicPanel";
import type { Mic } from "../player";

/** Where the lobby is (DUB-36): a party online or on the local server, or Singleplayer. */
export type LobbyMode = "online" | "local" | "solo";

interface Props {
  view: LobbyView;
  mode: LobbyMode;
  /** Your name, as the party knows it. */
  name: string;
  clipboard: ClipboardPort;
  /** The local server, for its address. */
  server?: ServerStatus | null;
  /** Close lobby (asks first when people are in it) or, alone, Change mode: back to the cards. */
  onClose: () => void;
  onRemove: (peer: number) => void;
  projects?: ProjectsPort;
  /** The project the party is for, picked here (Jakub, 19 Dec 15:21). */
  project?: string | null;
  onProject?: (id: string) => void;
  /** Singleplayer: record every line yourself (DUB-11). */
  onDubAlone?: (project: Project) => void;
  /** The picked project's characters, for the host session (DUB-9). */
  onCast?: (cast: CastCharacter[], project?: string) => void;
  /** Gives a character to someone (DUB-9). */
  onAssign?: (id: string, part: Part) => void;
  /** Starts recording with the players (DUB-12). */
  onStartRecording?: () => void;
  mic?: Mic;
  /** A new name for you (DUB-36). */
  onRename?: (name: string) => void;
  nameError?: NameError | null;
}

/** A part as a select value, and back. */
const partValue = (p: Part): string => p.kind === "player" ? `player:${p.name}` : p.kind;
const valuePart = (v: string): Part =>
  v.startsWith("player:") ? { kind: "player", name: v.slice(7) } : { kind: v === "host" ? "host" : "original" };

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

/** "Ola", "Ola and Sam", "Ola, Sam and Marek". */
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]);

// A grey device icon by the name, then the dot (Jakub, 17 Dec 20:24: like the Server panel's Connected list).
const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) auto 8px" };
const HOST_PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) auto 16px 30px" };
const CAST_COLS = { gridTemplateColumns: "36px 56px minmax(0, 1.4fr) 60px minmax(0, 1.6fr) minmax(0, 1.2fr)" };

/** Someone in the People list (DUB-36: the host is marked Host). Only a list where people can be removed has room for the
 * cross; elsewhere the dot is at the right edge (Jakub, 19 Dec 22:11). */
export function PersonRow({ name, device, connected, host, removable, onRemove }:
  { name: string; device: string; connected: boolean; host?: boolean; removable?: boolean; onRemove?: () => void }) {
  return (
    <div className="person" style={removable ? HOST_PEOPLE_COLS : PEOPLE_COLS}>
      <span className="srv-name">
        <DeviceIcon device={device} />
        <span style={{ fontWeight: 500, color: connected ? "var(--text)" : "var(--muted)" }}>{name}</span>
      </span>
      <span className="lbl">{host ? "Host" : ""}</span>
      <span className="person-dot c-mid" style={connected ? { background: "var(--ok)" } : { border: "1.5px solid var(--muted)" }}
        title={connected ? "Connected" : "Disconnected"} />
      {removable && (onRemove
        ? <button type="button" className="tp" aria-label={`Remove ${name}`} title={`Remove ${name} from the party`}
            onClick={onRemove} style={{ width: 26, height: 26 }}><Icon name="close" size={14} /></button>
        : <span />)}
    </div>
  );
}

/** Clips sent to a character's player (DUB-10): how far, a check mark, or a cross with Try again (Jakub, 19 Dec 21:15). */
function ClipsSent({ name, clips, onRetry }: { name: string; clips: ClipCount; onRetry: () => void }) {
  const { sent, failed, total } = clips;
  if (failed) {
    return (
      <>
        <span role="img" aria-label={failed === 1 ? "1 clip failed" : `${failed} clips failed`} title={failed === 1 ? "1 clip failed" : `${failed} clips failed`} style={{ color: "var(--rec-text)" }}><Icon name="close" size={14} /></span>
        <button type="button" className="tp" aria-label={`Try again ${name}`} title="Try again" onClick={onRetry} style={{ width: 26, height: 26 }}><Icon name="redo" size={14} /></button>
      </>
    );
  }
  if (sent >= total) return <span role="img" aria-label="All clips sent" title="All clips sent" style={{ color: "var(--ok)" }}><Icon name="check" size={14} /></span>;
  return <span className="mono" title={`${sent} of ${total} clips sent`}>{Math.floor((sent * 100) / total)}%</span>;
}

/** The top of the Party panel (DUB-36): the code or the address, how to share it, and the way out. */
function TopBlock({ view, mode, server, clipboard, onClose, onCopied }: Props & { onCopied: (said: string) => void }) {
  const copy = async (text: string, said: string) => {
    try {
      await clipboard.write(text);
      onCopied(said);
    } catch {
      onCopied("Couldn't copy. Select it and copy it yourself.");
    }
  };
  if (mode === "solo") {
    return (
      <div className="party-top">
        <div className="party-top-row">
          <span style={{ fontWeight: 500 }}>Singleplayer</span>
          <button type="button" className="btn" onClick={onClose}>Change mode</button>
        </div>
      </div>
    );
  }
  // The web app's address opens in a browser and joins from the app; without the web app, the server's own.
  const address = !server ? "" : server.web ? webAppUrl(server) : sharedUrl(server);
  const local = mode === "local";
  return (
    <div className="party-top">
      <div>
        <div className="lbl">{local ? "Server address" : "Lobby code"}</div>
        <div className="party-top-row">
          {local
            ? <button type="button" className="party-address" aria-label={`${address}, click to copy`} title="Click to copy" onClick={() => copy(address, "Address copied")}>{address}</button>
            : view.code
              ? <button type="button" id="code" className="party-code" aria-label={`${view.code}, click to copy`} title="Click to copy" onClick={() => copy(view.code!, "Code copied")}>{view.code}</button>
              : <div className="lbl" style={{ lineHeight: "36px" }}>Getting a code…</div>}
          <button type="button" className="tp" aria-label="Close lobby" title="Close lobby" onClick={onClose}><Icon name="close" size={16} /></button>
        </div>
      </div>
      <div className="party-actions">
        {local
          ? <>
              <button type="button" className="btn" onClick={() => copy(address, "Address copied")}><Icon name="copy" size={14} />Copy address</button>
              {/* With the web app on, browser players open it on this party: /j/local (DUB-31, DUB-37). */}
              {server?.web && <button type="button" className="btn" title="A link for players joining from a browser" onClick={() => copy(webAppLink(server), "Link copied")}><Icon name="link" size={14} />Copy browser link</button>}
            </>
          : <>
              <button type="button" className="btn" aria-label="Copy lobby code" disabled={!view.code} onClick={() => copy(view.code!, "Code copied")}><Icon name="copy" size={14} />Copy code</button>
              {/* Only when the app knows the web client's address (DUB-15). */}
              {view.joinLink && <button type="button" className="btn" title="A link for players joining from a browser" onClick={() => copy(view.joinLink!, "Link copied")}><Icon name="link" size={14} />Copy browser link</button>}
            </>}
      </div>
    </div>
  );
}

/** H8 Party lobby for the host and Singleplayer: the cast on the left, the Party panel on the right (DUB-36). */
export function LobbyScreen(props: Props) {
  const { view, mode, name, onRemove, project, onProject } = props;
  const solo = mode === "solo";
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
  // Nothing for the host's own characters or the original voice.
  const clipsSent = (id: string, character: string) => {
    const c = view.cast?.find((x) => x.id === id);
    if (c?.part.kind !== "player" || !c.clips) return null;
    return <ClipsSent name={character} clips={c.clips} onRetry={() => props.onAssign?.(id, c.part)} />;
  };
  const partOf = (id: string): Part => view.cast?.find((c) => c.id === id)?.part ?? { kind: "original" };
  const choosing = !solo && !!props.onAssign;
  // With players (DUB-12): every player needs all their clips.
  const clipsIn = !!cast && cast.characters.every((c) => { const x = view.cast?.find((y) => y.id === c.id); return x?.part.kind !== "player" || !x.clips || x.clips.sent >= x.clips.total; });
  // The next game waits for players still in the last one (DUB-49).
  const away = view.players.filter((p) => p.connected && p.inLobby === false).map((p) => p.name);
  const waiting = !solo && away.length ? `Waiting for ${listed(away)} to go back to the lobby` : "";
  const why = !picked ? "Pick a project first" : !cast ? "" : !cast.lines.length ? "Find or add lines first"
    : solo ? undefined : !clipsIn ? "Waiting for clips to reach the players" : waiting || undefined;
  // Players with no character (Jakub, 19 Dec 20:12); you too when nobody plays anyone.
  const parts = cast?.characters.map((c) => partOf(c.id)) ?? [];
  const idle = view.players.map((p) => p.name).filter((n) => !parts.some((p) => p.kind === "player" && p.name === n));
  if (parts.every((p) => p.kind === "original")) idle.unshift("You");
  const idleText = `${listed(idle)} ${idle.length > 1 || idle[0] === "You" ? "have" : "has"} no character`;
  const missing = !picked ? "✕ No project picked" : !cast ? "" : !cast.characters.length ? "✕ No characters" : !cast.lines.length ? "✕ No lines" : "";
  const [asking, setAsking] = useState(false);
  const startOk = why === undefined && (solo ? !!props.onDubAlone : !!props.onStartRecording);
  // "Code copied" and the like go in the status bar for a few seconds.
  const [copied, setCopied] = useState("");
  const copyFailed = copied.startsWith("Couldn't");
  const [nameMsg, setNameMsg] = useState("");
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(""), 3000);
    return () => clearTimeout(t);
  }, [copied]);
  useEffect(() => setCopied(""), [view.code]);
  return (
    <>
      <ProjectUpdate projects={props.projects} id={picked?.id} />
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
          <div className="th" style={CAST_COLS}><span className="c-num">#</span><span className="c-mid">Colour</span><span>Character</span><span className="c-num">Lines</span><span>Played by</span><span className="c-mid">{solo ? "" : "Clips sent"}</span></div>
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
                          options={[{ value: "host", label: `${name} (you)` },
                            ...view.players.map((p) => ({ value: `player:${p.name}`, label: p.name })), { value: "original", label: "Keep original voice" }]} />
                      : <span className="lbl">{solo ? "You" : "Original voice"}</span>}
                    <span className="lbl c-mid clips-sent">{clipsSent(c.id, c.name)}</span>
                  </div>
                ))}
        </main>
        <aside className="lobby-side" aria-label="Party">
          <div className="phd">
            <span>Party</span>
            {/* Only through a relay (Jakub, 17 Dec 21:26). */}
            {mode === "online" && <ConnectionStatus connection={hostConnection(view)} />}
          </div>
          <TopBlock {...props} onCopied={setCopied} />
          <div className="party-me">
            <NameField name={name} onRename={props.onRename} error={props.nameError} onError={setNameMsg} />
            {props.mic && <MicField mic={props.mic} />}
          </div>
          <div className="phd"><span>People</span><span className="count mono">{view.players.length + 1}</span></div>
          <PersonRow name={`${name} (you)`} device="Desktop" connected host={!solo} removable={!solo} />
          {view.players.map((p) => (
            <PersonRow key={p.peer} name={p.name} device={p.device === "browser" ? "Browser" : "Desktop"} connected={p.connected} removable onRemove={() => onRemove(p.peer)} />
          ))}
        </aside>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">
          <Notices items={[
            ...errorItems(nameMsg, copyFailed ? copied : ""),
            copied && !copyFailed
              ? <span style={{ fontSize: 12, color: "var(--ok)" }}>{copied}</span>
              : view.status === "reconnecting"
                ? <span style={{ fontSize: 12, color: "var(--warn)" }}>Connection lost. Reconnecting…</span>
                : (missing || parts.length > 0 && choosing) && <span style={{ fontSize: 12, color: "var(--muted)" }}>{missing}
                    {choosing && parts.length > 0 && (idle.length
                      ? <><span aria-hidden="true">✕ </span><span>{idleText}</span></>
                      : <><span aria-hidden="true" style={{ color: "var(--ok)" }}>✓ </span><span>Everyone has a part</span></>)}</span>,
            waiting && view.status !== "reconnecting" && <span style={{ fontSize: 12, color: "var(--muted)" }}>{waiting}</span>,
          ]} />
        </div>
        <button type="button" className="btn pri" disabled={!startOk} title={why}
          onClick={() => { if (!picked) return; if (solo) props.onDubAlone?.(picked); else if (idle.length) setAsking(true); else props.onStartRecording?.(); }}>Start recording</button>
      </footer>
      {asking && (
        <ConfirmDialog title="Start recording?" yes="Start recording" no="Cancel" onNo={() => setAsking(false)} onYes={() => { setAsking(false); props.onStartRecording?.(); }}>
          {idleText}. Are you sure you want to start?
        </ConfirmDialog>
      )}
    </>
  );
}
