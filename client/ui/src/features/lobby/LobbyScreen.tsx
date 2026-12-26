import { DeviceIcon } from "../../components/DeviceIcon";
import { useEffect, useState } from "react";
import type { CastCharacter, ClipboardPort, ClipCount, LobbyView, NameError, CastPart as Part, Project, ProjectsPort, Script, ServerStatus } from "../../ports";
import { Icon } from "../../components/Icon";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { Status } from "../../components/Status";
import { ConnectionStatus, connectionOf } from "../../components/ConnectionStatus";
import { ColourSquare } from "../../components/Colour";
import { CopyValue } from "../../components/CopyValue";
import { Empty } from "../../components/Empty";
import { CopyButton } from "../../components/Field";
import { andPeople } from "../../components/peopleList";
import { sharedAddress, webAppLink } from "../local-server/address";
import { Select } from "../../components/Select";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { keepOriginal } from "../notifications/partyNotes";
import { PartyAddress, copyText, useSaid } from "./PartyAddress";
import { RemovePlayerDialog } from "./RemovePlayerDialog";
import { NameField } from "../play/NameField";
import { MicField } from "../player/MicPanel";
import type { Mic } from "../player";

/** Where the lobby is (DUB-36): a party online or on the local server, or Singleplayer. */
type LobbyMode = "online" | "local" | "solo";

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
  onProject?: (id: string | null) => void;
  /** Singleplayer: record every line yourself (DUB-11). */
  onDubAlone?: (project: Project) => void;
  /** The picked project's characters, for the host session (DUB-9). */
  onCast?: (cast: CastCharacter[], project?: string) => void;
  /** Gives a character to someone (DUB-9). */
  onAssign?: (id: string, part: Part) => void;
  /** Starts recording with the players (DUB-12). */
  onStartRecording?: () => void;
  /** What the last game's export is doing: the next game waits for it (DUB-127). */
  exporting?: string;
  /** Players with a character who left, for as long as nobody else plays it (finding 33). */
  left?: { name: string; characters: string[] }[];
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
    // Its voices may be made again while the lobby is open (DUB-102). One being cut goes until it's done, then its
    // characters and lines are read again (DUB-122).
    const stop = projects.subscribe((p) => setReady((l) => {
      if (!l || p.state !== "ready") return l?.filter((r) => r.id !== p.id) ?? l;
      return l.some((r) => r.id === p.id) ? l.map((r) => (r.id === p.id ? p : r)) : [p, ...l];
    }));
    return () => { live = false; stop(); };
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

// A grey device icon by the name, then the status (Jakub, 17 Dec 20:24: like the Server panel's Connected list).
const PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) auto 16px" };
const OVER_PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) auto" };
const HOST_PEOPLE_COLS = { gridTemplateColumns: "minmax(0, 1fr) auto 16px 28px" };
const CAST_COLS = { gridTemplateColumns: "24px 48px minmax(0, 1.2fr) 48px minmax(0, 1.6fr) 96px" };

/** Someone in the People list (DUB-36: the host is marked Host). Only a list where people can be removed has room for the
 * cross; elsewhere the status is at the right edge (Jakub, 19 Dec 22:11). */
export function PersonRow({ name, device, connected, host, removable, onRemove }:
  { name: string; device: string;
    /** Not given once the party ended: there is no connection to show. */
    connected?: boolean; host?: boolean; removable?: boolean; onRemove?: () => void }) {
  return (
    <div className="person" style={removable ? HOST_PEOPLE_COLS : connected === undefined ? OVER_PEOPLE_COLS : PEOPLE_COLS}>
      <span className="srv-name">
        <DeviceIcon device={device} />
        <span className="b cut" style={connected ? undefined : { color: "var(--muted)" }}>{name}</span>
      </span>
      <span className="lbl">{host ? "Host" : ""}</span>
      {connected !== undefined && <Status is={connected ? "connected" : "disconnected"} iconOnly />}
      {removable && (onRemove
        ? <button type="button" className="tp" aria-label={`Remove ${name}`} title={`Remove ${name} from the party`}
            onClick={onRemove}><Icon name="person-remove" /></button>
        : <span />)}
    </div>
  );
}

/** Clips sent to a character's player (DUB-10): how far, a check mark, or an error with Try again (Jakub, 19 Dec 21:15). */
function ClipsSent({ name, clips, onRetry }: { name: string; clips: ClipCount; onRetry: () => void }) {
  const { sent, failed, total } = clips;
  if (failed) {
    return (
      <>
        <Status is="failed" text={failed === 1 ? "1 clip failed" : `${failed} clips failed`} iconOnly />
        <button type="button" className="tp" aria-label={`Try again ${name}`} title="Try again" onClick={onRetry}><Icon name="retry" /></button>
      </>
    );
  }
  if (sent >= total) return <Status is="sent" iconOnly />;
  return <span className="mono" title={`${sent} of ${total} clips sent`}><Status is="sending" text={`${Math.floor((sent * 100) / total)}%`} /></span>;
}

/** The top of the Party panel (DUB-36): the code or the address, how to share it, and the way out. */
function TopBlock({ view, mode, server, clipboard, onClose, onCopied }: Props & { onCopied: (said: string, problem?: boolean) => void }) {
  if (mode === "solo") {
    return (
      <div className="row">
        <Icon name="person" size={20} /><span className="b grow">Singleplayer</span>
        <button type="button" className="btn" onClick={onClose}>Change mode</button>
      </div>
    );
  }
  // The server's own address, for the app's players (Jakub, 26 Dec: "The copy should copy server address not website
  // address"); the browser link below is for the others.
  const address = server ? sharedAddress(server) : "";
  const local = mode === "local";
  // With the web app on, browser players open it on this party: /j/local (DUB-31, DUB-37); online only when the app knows
  // the web client's address (DUB-15).
  const link = local ? (server?.web ? webAppLink(server) : null) : view.joinLink;
  return (
    <>
      {/* Copy and the way out side by side, level with the code (Jakub, 22 Dec 18:54). */}
      <div>
        <div className="lbl">{local ? "Server address" : "Lobby code"}</div>
        <div className="row party-row">
          {local ? <PartyAddress address={address} clipboard={clipboard} say={onCopied} /> : <>
            <span className="grow">
              {view.code
                ? <button type="button" id="code" className="party-code" aria-label={`${view.code}, click to copy`} title="Click to copy" onClick={() => void copyText(clipboard, view.code!, "Code copied", onCopied)}>{view.code}</button>
                : <span className="party-wait">Getting a code…</span>}
            </span>
            {view.code && <CopyButton className="btn sq" label="code" text={view.code} clipboard={clipboard} note={onCopied} said="Code copied" />}
          </>}
          <button type="button" className="btn sq del" aria-label="Close lobby" title="Close lobby" onClick={onClose}><Icon name="leave" /></button>
        </div>
      </div>
      {link && (
        <div title="A link for players joining from a browser">
          <span className="ilb">Browser link</span>
          <CopyValue label="Browser link" copyLabel="browser link" text={link} clipboard={clipboard} note={onCopied} said="Link copied" />
        </div>
      )}
    </>
  );
}

/** H8 Party lobby for the host and Singleplayer: the cast on the left, the Party panel on the right (DUB-36). */
export function LobbyScreen(props: Props) {
  const { view, mode, name, onRemove, project, onProject } = props;
  const solo = mode === "solo";
  const ready = useReady(props.projects);
  const chosen = ready?.find((p) => p.id === project) ?? null;
  // One whose voices are out of date is unselected, for the players too (Jakub, 26 Dec: "disallow selecting of this project.
  // if one was select it, unselect it"). Not in a game, nor before a lost connection says whether there is one.
  const stale = !!chosen?.needsVoices && !view.recording && view.status !== "reconnecting";
  const picked = stale ? null : chosen;
  const cast = useCast(props.projects, picked?.id ?? null);
  const pickedId = picked?.id;
  // The host session learns the characters, with their line counts (DUB-9).
  const onCast = props.onCast;
  useEffect(() => {
    if (!cast || !onCast) return;
    onCast(cast.characters.map((c) => ({ id: c.id, name: c.name, colour: c.colour, lines: cast.lines.filter((l) => l.character === c.id).length })), pickedId);
  }, [cast, onCast, pickedId]);
  useEffect(() => {
    if (!stale) return;
    onProject?.(null);
    onCast?.([]);
  }, [stale, onProject, onCast]);
  // Nothing for the host's own characters or the original voice.
  const clipsSent = (id: string, character: string) => {
    const c = view.cast?.find((x) => x.id === id);
    if (c?.part.kind !== "player" || !c.clips) return null;
    return <ClipsSent name={character} clips={c.clips} onRetry={() => props.onAssign?.(id, c.part)} />;
  };
  const partOf = (id: string): Part => view.cast?.find((c) => c.id === id)?.part ?? { kind: "original" };
  const choosing = !solo && !!props.onAssign;
  // With players (DUB-12): every player needs all their clips. Why they don't have them goes in the status bar (DUB-138).
  const behind = (cast?.characters ?? []).flatMap((c) => {
    const x = view.cast?.find((y) => y.id === c.id);
    return x?.part.kind === "player" && x.clips && x.clips.sent < x.clips.total ? [{ who: x.part.name, failed: x.clips.failed > 0 }] : [];
  });
  const here = (n: string) => view.players.some((p) => p.name === n && p.connected);
  const names = (of: typeof behind) => andPeople([...new Set(of.map((b) => b.who))]);
  const gone = behind.filter((b) => !here(b.who)), failed = behind.filter((b) => here(b.who) && b.failed);
  const clips = !behind.length ? null
    : gone.length ? message("lost", `Waiting for ${names(gone)} to come back`)
    : failed.length ? message("err", `Some clips didn't reach ${names(failed)}. Try again in Clips sent.`)
    : message("work", `Sending clips to ${names(behind)}`);
  const connecting = !solo && view.status === "connecting";
  // The next game waits for players still in the last one (DUB-49).
  const away = view.players.filter((p) => p.connected && p.inLobby === false).map((p) => p.name);
  const waiting = props.exporting ?? (!solo && away.length ? `Waiting for ${andPeople(away)} to go back to the lobby` : "");
  const why = !picked ? "Pick a project first" : picked.needsVoices ? "Regenerate the voices first" : !cast ? "" : !cast.lines.length ? "Find or add lines first"
    : connecting ? "Connecting…"
    : props.exporting ?? (solo ? undefined : behind.length ? "Waiting for clips to reach the players" : waiting || undefined);
  // Players with no character (Jakub, 19 Dec 20:12); you too when nobody plays anyone.
  const parts = cast?.characters.map((c) => partOf(c.id)) ?? [];
  const idle = view.players.map((p) => p.name).filter((n) => !parts.some((p) => p.kind === "player" && p.name === n));
  if (parts.every((p) => p.kind === "original")) idle.unshift("You");
  const idleText = `${andPeople(idle)} ${idle.length > 1 || idle[0] === "You" ? "have" : "has"} no character`;
  const left = (props.left ?? []).filter((l) => !view.players.some((p) => p.name === l.name))
    .map((l) => ({ ...l, characters: cast?.characters.filter((c) => l.characters.includes(c.id) && partOf(c.id).kind === "original").map((c) => c.name) ?? [] }))
    .filter((l) => l.characters.length);
  // Until the list and the picked project are read nothing is said, not even that they load (finding 41).
  const missing = !ready ? "" : !picked ? "No project picked" : picked.needsVoices ? "Voices out of date: regenerate them in Projects" : !cast ? "" : !cast.characters.length ? "No characters" : !cast.lines.length ? "No lines" : "";
  const [asking, setAsking] = useState(false);
  // Who the cross was pressed for (DUB-85); looked up each time, as they may rename or leave while it asks.
  const [removing, setRemoving] = useState<number | null>(null);
  const leaver = view.players.find((p) => p.peer === removing);
  const startOk = why === undefined && (solo ? !!props.onDubAlone : !!props.onStartRecording);
  // "Code copied" and the like go in the status bar for a few seconds.
  const { text: copied, problem: copyFailed, say: said } = useSaid();
  const [nameMsg, setNameMsg] = useState("");
  useEffect(() => said(""), [view.code, said]);
  return (
    <>
      <div className="panes">
        <main className="card lobby-main" aria-label="Cast">
          <div className="cast-top tight">
            <h2 className="h2 grow">Cast</h2>
            <label htmlFor="proj">Project</label>
            <Select id="proj" style={{ width: 320 }} disabled={view.recording /* the game is everyone's (DUB-121) */} value={picked?.id ?? ""} placeholder={ready ? "Pick a project" : ""} onChange={(v) => onProject?.(v)}
              none={ready ? "No projects yet" : undefined}
              options={(ready ?? []).map((p) => ({ value: p.id, label: p.name, disabled: p.needsVoices, mark: p.needsVoices ? "Voices out of date" : undefined }))} />
          </div>
          <div className="th" style={CAST_COLS}><span className="c-num">#</span><span className="c-mid">Colour</span><span>Character</span><span className="c-num">Lines</span><span>Played by</span><span className="c-mid">{solo ? "" : "Clips sent"}</span></div>
          {!picked
            ? ready && <Empty>Pick a project to see its characters here.</Empty>
            : cast && cast.characters.length === 0
              ? <Empty>{picked.name} has no characters. Add them in the line editor (Projects, then Edit).</Empty>
              : cast?.characters.map((c, i) => (
                  <div key={c.id} className="tr" style={CAST_COLS} data-character={c.name}>
                    <span className="lbl mono c-num">{i + 1}</span>
                    <span className="c-mid"><ColourSquare colour={c.colour} /></span>
                    <span className="b cut">{c.name}</span>
                    <span className="mono c-num">{cast.lines.filter((l) => l.character === c.id).length}</span>
                    {choosing
                      ? <Select label={`${c.name} played by`} value={partValue(partOf(c.id))} onChange={(v) => props.onAssign!(c.id, valuePart(v))}
                          options={[{ value: "host", label: `${name} (you)` },
                            ...view.players.map((p) => ({ value: `player:${p.name}`, label: p.name })), { value: "original", label: "Keep original voice" }]} />
                      : <span>{solo ? "You" : "Original voice"}</span>}
                    <span className="c-mid clips-sent tight">{clipsSent(c.id, c.name)}</span>
                  </div>
                ))}
        </main>
        <aside className="card lobby-side" aria-label="Party">
          <div className="phd">
            <h2>Party</h2>
            {/* Only through a relay (Jakub, 17 Dec 21:26). */}
            {mode === "online" && <ConnectionStatus connection={connectionOf(view)} />}
          </div>
          <div className="party-me">
            <TopBlock {...props} onCopied={said} />
            <NameField name={name} onRename={props.onRename} error={props.nameError} onError={setNameMsg} />
            {props.mic && <MicField mic={props.mic} />}
          </div>
          <div className="phd people-h"><h2>People</h2><span className="count">{view.players.length + 1}</span></div>
          <PersonRow name={`${name} (you)`} device="Desktop" connected host={!solo} removable={!solo} />
          {view.players.map((p) => (
            <PersonRow key={p.peer} name={p.name} device={p.device === "browser" ? "Browser" : "Desktop"} connected={p.connected} removable onRemove={() => setRemoving(p.peer)} />
          ))}
        </aside>
      </div>
      <StatusBar messages={[
        ...errors(nameMsg, copyFailed ? copied : ""),
        view.status === "reconnecting" && message("back", "Connection lost. Reconnecting…"),
        connecting && message("work", "Connecting…"),
        message("warn", missing),
        ...left.map((l) => message("warn", `${l.name} left. ${keepOriginal(l.characters)}`)),
        choosing && parts.length > 0 && (idle.length ? message("warn", idleText) : why === undefined && message("ok", "Everyone has a character")),
        !solo && view.status !== "reconnecting" && clips,
        view.status !== "reconnecting" && message("work", waiting),
        !copyFailed && message("ok", copied),
      ]}>
        <button type="button" className="btn pri" disabled={!startOk} title={why}
          onClick={() => { if (!picked) return; if (solo) props.onDubAlone?.(picked); else if (idle.length) setAsking(true); else props.onStartRecording?.(); }}><Icon name="record" />Start recording</button>
      </StatusBar>
      {asking && (
        <ConfirmDialog kind="ask" title="Start recording?" yes="Start recording" no="Cancel" onNo={() => setAsking(false)} onYes={() => { setAsking(false); props.onStartRecording?.(); }}>
          {idleText}. Are you sure you want to start?
        </ConfirmDialog>
      )}
      {leaver && (
        <RemovePlayerDialog name={leaver.name} plays={!!view.cast?.some((c) => c.part.kind === "player" && c.part.name === leaver.name)}
          onNo={() => setRemoving(null)} onYes={() => { setRemoving(null); onRemove(leaver.peer); }} />
      )}
    </>
  );
}
