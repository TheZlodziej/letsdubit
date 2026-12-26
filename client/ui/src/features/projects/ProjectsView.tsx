import { useEffect, useRef, useState } from "react";
import { AskVoices } from "../../components/AskVoices";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import { Menu, type MenuItem } from "../../components/Menu";
import { NameDialog } from "../../components/NameDialog";
import { Empty } from "../../components/Empty";
import { bothClicks } from "../../components/doubleClick";
import { SearchField } from "../../components/Field";
import { SortHead, sorted, useSort } from "../../components/SortHead";
import { Glow } from "../../components/Glow";
import { Status } from "../../components/Status";
import { SavedTo, StatusBar, message } from "../../components/StatusBar";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import type { Voicing } from "../../components/useVoicing";
import { PROJECT_FILE_EXTENSION, type ClipboardPort, type FindHints, type PickerPort, type Project, type ProjectsPort, type SpeechPort } from "../../ports";
import { DETECT } from "../speech/FindOptions";
import { useModelDownload } from "../speech/useModelDownload";
import { stepName } from "../speech/steps";
import { dateTime, fileName, length, size } from "./format";
import { NewProjectDialog } from "./NewProjectDialog";
import { RegenerateDialog } from "./RegenerateDialog";

// The name keeps room for a few words when the window is narrow (DUB-18: names vanished).
/** The Name column: flexible until it's resized, then that width, kept (Jakub, 17 Dec 15:11). */
const NAME_WIDTH = "letsdubit.projects.nameWidth";
const NAME_MIN = 160, NAME_MAX = 2000;
const savedName = () => { const n = Number(localStorage.getItem(NAME_WIDTH)); return n >= NAME_MIN && n <= NAME_MAX ? n : null; };
/** The other columns are at least as wide as what they hold. In a wide window they share the room with Name, so Name can
 *  take it from them (DUB-160); at most all of it, so the table never scrolls sideways (DUB-51). */
const OTHERS = [76, 44, 60, 68, 136].map((w) => `minmax(${w}px, ${w / 300}fr)`).join(" ");
export const cols = (name: number | null) => ({ gridTemplateColumns: `minmax(160px, ${name ? `${name}px` : "1fr"}) ${OTHERS} 92px`, columnGap: 16 });
export const COLS = cols(null);
// Size and the full date (DUB-51) fit the 960 px window: the fixed columns are as narrow as what they hold.
// Numbers sit right, words left, the length in the middle (Jakub, 17 Dec 15:11).

function NameResize({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const clamp = (v: number) => Math.max(NAME_MIN, Math.min(NAME_MAX, Math.round(v)));
  return (
    <span role="separator" aria-orientation="vertical" aria-label="Resize the Name column" aria-valuemin={NAME_MIN} aria-valuemax={NAME_MAX}
      aria-valuenow={value ?? undefined} tabIndex={0} className="col-resize"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        start.current = { x: e.clientX, w: e.currentTarget.parentElement!.getBoundingClientRect().width };
      }}
      onPointerMove={(e) => { const s = start.current; if (s) onChange(clamp(s.w + e.clientX - s.x)); }}
      onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }}
      onKeyDown={(e) => {
        const d = e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0;
        if (!d) return;
        e.preventDefault();
        // The width kept can be more than there is room for.
        onChange(clamp(Math.min(value ?? NAME_MAX, e.currentTarget.parentElement!.getBoundingClientRect().width) + d));
      }} />
  );
}

const isProjectFile = (path: string) => path.toLowerCase().endsWith(`.${PROJECT_FILE_EXTENSION}`);

/** What each project offers, for its row, its ⋯ button and right-click. */
interface ProjectActions {
  edit: (p: Project) => void;
  host: (p: Project) => void;
  rename: (p: Project) => void;
  reveal: (p: Project) => void;
  retry: (p: Project) => void;
  remove: (p: Project) => void;
  stop: (p: Project) => void;
  /** Export project (DUB-52), where the platform can write project files. */
  exportFile?: (p: Project) => void;
  /** Regenerate (DUB-102), where the platform can. */
  regenerate?: (p: Project, what: Regenerate) => void;
}
type Regenerate = "all" | "lines" | "voices";

/** Downloading, copying files or finding lines: it can't be edited, renamed or deleted yet, but it can be stopped (DUB-68), as can making its voices (DUB-153). */
const busy = (p: Project) => p.state === "downloading" || p.state === "copying" || p.state === "finding";

function menuItems(p: Project, a: ProjectActions, stopping = false, making = false, recorded = false): MenuItem[] {
  const ready = p.state === "ready";
  // Nor deleted while its voices are made (DUB-63) or it's recorded (DUB-122).
  const copying = busy(p) || making || recorded;
  // Only a project that can be played is hosted or exported (Jakub, 24 Dec: "They should be only allowed when the video is
  // actually playable"). One with its voices out of date can still be edited.
  const playable = ready && !making && !p.needsVoices;
  // Always Edit, Rename, then the rest, then Reveal in File Explorer (Jakub, 20 Dec 13:54), then Delete
  // alone after the divider (Jakub, 20 Dec 21:05).
  return [
    ...(ready ? [{ label: "Edit", icon: "edit" as const, onSelect: () => a.edit(p), disabled: making || recorded }] : []),
    { label: "Rename", icon: "rename", onSelect: () => a.rename(p), disabled: copying },
    ...(ready ? [{ label: "Play", icon: "play-tab" as const, onSelect: () => a.host(p), disabled: !playable }] : []),
    ...(ready && a.regenerate ? [{ label: "Regenerate", icon: "retry" as const, disabled: making || recorded, items: [
      { label: "All", icon: "retry" as const, onSelect: () => a.regenerate!(p, "all") },
      { label: "Characters and lines", icon: "users" as const, onSelect: () => a.regenerate!(p, "lines") },
      { label: "Voices", icon: "volume" as const, onSelect: () => a.regenerate!(p, "voices") },
    ] }] : []),
    ...(p.state === "unfinished" ? [{ label: "Try again", icon: "retry" as const, onSelect: () => a.retry(p) }] : []),
    ...(busy(p) || making ? [{ label: stopping ? "Stopping…" : "Stop", icon: "stop" as const, onSelect: () => a.stop(p), disabled: stopping }] : []),
    ...(ready && a.exportFile ? [{ label: "Export project", icon: "export" as const, onSelect: () => a.exportFile!(p), disabled: !playable }] : []),
    { label: "Reveal in File Explorer", icon: "folder", onSelect: () => a.reveal(p) },
    { label: "Delete", icon: "trash", onSelect: () => a.remove(p), disabled: copying, danger: true },
  ];
}

/** H1 Projects: New project imports a video; each row shows its playback copy's progress. */
export function ProjectsView({ projects, recorded = null, picker, speech, clipboard, onHost, onEdit, onList }: {
  projects?: ProjectsPort;
  /** The ids of the projects there are, each time they change. */
  onList?: (ids: string[]) => void;
  /** The project the party is recording: it can't be changed until that ends (Jakub, 24 Dec). */
  recorded?: string | null;
  picker?: PickerPort; speech?: SpeechPort; clipboard?: ClipboardPort; onHost: (p: Project) => void; onEdit: (p: Project) => void;
}) {
  const [rows, setRows] = useState<Project[] | null>(null);
  const [status, setStatus, statusBad] = useNote();
  /** Why there is no list: its folder is missing or can't be read. */
  const [listError, setListError] = useState("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Project | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  // Finding the lines again replaces them: asked first (DUB-102).
  const [askVoices, setAskVoices] = useState<Project | null>(null);
  const [replacing, setReplacing] = useState<{ p: Project; all: boolean; find: FindHints } | null>(null);
  const [menu, setMenu] = useState<{ p: Project; x: number; y: number } | null>(null);
  // As it is now, not as it was when the menu opened.
  const menuFor = menu && (rows?.find((r) => r.id === menu.p.id) ?? menu.p);
  const [nameWidth, setNameWidthNow] = useState(savedName);
  const setNameWidth = (w: number) => { setNameWidthNow(w); localStorage.setItem(NAME_WIDTH, String(w)); };
  const grid = cols(nameWidth);
  // Stopping can take a few seconds (whisper stops between steps): say so at once (Jakub, 17 Dec 15:09).
  const [stopping, setStopping] = useState<string[]>([]);
  // The app knows it too, for a list opened meanwhile (DUB-124).
  const isStopping = (p: Project) => stopping.includes(p.id) || !!p.stopping;
  // Export and import take a while with a long video: what runs stays in the status bar until it's done (DUB-52).
  const [working, setWorking] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  // Events heard for each project: a command's answer is older than any event that came first
  // (the desktop starts the work before it answers), so it mustn't replace them.
  const heard = useRef(new Map<string, number>());
  useEffect(() => {
    if (!projects) return setRows([]);
    let live = true;
    const stop = projects.subscribe((p) => { if (!live) return; heard.current.set(p.id, (heard.current.get(p.id) ?? 0) + 1); put(p); });
    // Rows heard of while the list was read are newer than the list (DUB-124).
    const newer = (now: Project[]) => now.filter((r) => heard.current.has(r.id));
    let missing = false;
    const load = () => projects.list().then((l) => {
      if (!live) return;
      missing = false;
      setListError("");
      setRows((now) => { const kept = newer(now ?? []); return [...kept, ...l.filter((r) => !kept.some((k) => k.id === r.id))]; });
    }, (e) => { if (live) { missing = true; setListError(String(e)); } });
    void load();
    // Its disk may be back (DUB-149).
    const again = () => { if (missing) void load(); };
    addEventListener("focus", again);
    return () => { live = false; stop(); removeEventListener("focus", again); };
  }, [projects]);

  const put = (p: Project) => setRows((all) => (all ?? []).some((r) => r.id === p.id) ? all!.map((r) => (r.id === p.id ? p : r)) : [p, ...(all ?? [])]);
  /** Puts a command's answer, unless an event for that project came while it was waited for. */
  const answer = async (id: string | null, call: () => Promise<Project>) => {
    const before = id ? heard.current.get(id) ?? 0 : 0;
    const p = await call();
    if ((heard.current.get(p.id) ?? 0) === before) put(p);
  };
  const run = async (what: () => Promise<void>) => {
    setStatus("");
    setSaved(null);
    try { await what(); } catch (e) { setStatus(String(e), PROBLEM_MS); }
  };
  /** Runs a project file's export or import, saying `doing` until it's done. */
  const long = (doing: string, what: () => Promise<void>) => run(async () => {
    setWorking(doing);
    try { await what(); } finally { setWorking(null); }
  });
  const exportFile = projects?.exportFile && picker?.saveProjectFile ? (p: Project) => void run(async () => {
    const to = await picker.saveProjectFile!(p.name);
    if (!to) return;
    await long(`Exporting ${p.name}…`, async () => setSaved(await projects.exportFile!(p.id, to)));
  }) : undefined;
  // A project already in Projects is asked about before it's imported again (Jakub, 20 Dec 13:51).
  const [asking, setAsking] = useState<{ path: string; name: string }[]>([]);
  const importOne = (path: string, again = false) => long(`Importing ${fileName(path)}…`, async () => {
    const got = await projects!.importFile!(path, again);
    if ("alreadyThere" in got) { setAsking((a) => [...a, { path, name: got.alreadyThere }]); return; }
    put(got.project);
    setStatus(`Imported ${got.project.name}`);
  });
  const importFiles = async (paths: string[]) => {
    for (const path of paths) await importOne(path);
  };
  const answerAsking = (again: boolean) => {
    const [first] = asking;
    setAsking((a) => a.slice(1));
    if (again && first) void importOne(first.path, true);
  };
  const canImport = !!projects?.importFile;
  const importFile = canImport && picker?.projectFile ? () => void run(async () => {
    const path = await picker.projectFile!();
    if (path) await importFiles([path]);
  }) : undefined;
  // A project file opened from the file manager is imported here (DUB-52).
  const opened = useRef(importFiles);
  opened.current = importFiles;
  useEffect(() => (canImport && projects?.onOpened ? projects.onOpened((paths) => void opened.current(paths)) : undefined), [projects, canImport]);
  // Or dropped on the list (DUB-83), unless something runs or a dialog is open: New project takes the drop itself.
  const [over, setOver] = useState(false);
  const canDrop = canImport && !listError && !working && !adding && !renaming && !removing && !replacing && !askVoices && !asking.length;
  const dropped = useRef((_: string[]) => {});
  dropped.current = (paths) => {
    if (!canDrop || !paths.length) return;
    const files = paths.filter(isProjectFile);
    if (files.length) void importFiles(files);
    else { setSaved(null); setStatus(`${fileName(paths[0])} isn't a project file. Use ${PROJECT_FILE_EXTENSION.toUpperCase()}.`, PROBLEM_MS); }
  };
  useEffect(() => (canImport ? picker?.onFileDrag?.((d) => {
    setOver(d.kind === "over");
    if (d.kind === "drop") dropped.current(d.paths);
  }) : undefined), [picker, canImport]);
  const actions: ProjectActions = {
    edit: onEdit,
    host: onHost,
    rename: setRenaming,
    reveal: (p) => void run(() => projects!.reveal(p.id)),
    retry: (p) => void run(() => answer(p.id, () => projects!.retry(p.id))),
    stop: (p) => { setStopping((ids) => (ids.includes(p.id) ? ids : [...ids, p.id])); void run(() => projects!.stop(p.id)); },
    remove: setRemoving,
    exportFile,
    regenerate: projects?.regenerateVoices && projects.regenerateLines ? (p, what) => (what === "voices" ? void makeVoices(p) : setReplacing({ p, all: what === "all", find: p.find ?? DETECT })) : undefined,
  };
  const remove = (p: Project) => run(async () => {
    setRemoving(null);
    await projects!.remove(p.id);
    setRows((all) => all!.filter((r) => r.id !== p.id));
    setStatus(`Deleted ${p.name}`);
  });

  // Started in New project, or on another screen (DUB-149).
  const downloading = useModelDownload(speech, adding);
  const models = downloading !== null && message("work", `Downloading the models, ${downloading}%`);

  // The voices are made in the background, also when that began in the editor: each row shows how far (Jakub, 21 Dec
  // 03:40: "Add loading state in the projects list").
  const [voicing, setVoicing] = useState<Record<string, Voicing>>({});
  useEffect(() => {
    const works = (id: string) => rows?.some((r) => r.id === id && (busy(r) || !!voicing[id]));
    setStopping((ids) => (ids.every(works) ? ids : ids.filter(works)));
  }, [rows, voicing]);
  const voiced = (id: string) => setVoicing((v) => { const { [id]: _, ...rest } = v; return rest; });
  const makeVoices = (p: Project) => run(async () => {
    setVoicing((v) => ({ ...v, [p.id]: { percent: 0 } }));
    try { await projects!.regenerateVoices!(p.id); } finally { voiced(p.id); }
  });
  const ids = (rows ?? []).map((r) => r.id).join("\n");
  const read = rows !== null && !listError;
  useEffect(() => { if (read) onList?.(ids.split("\n").filter(Boolean)); }, [read, ids, onList]);
  useEffect(() => {
    let live = true;
    const all = ids.split("\n").filter(Boolean);
    const offs = all.flatMap((id) => [
      projects?.onVoicesProgress?.(id, (percent, step) => setVoicing((v) => ({ ...v, [id]: { percent, step } }))),
      projects?.onOriginals?.(id, () => voiced(id)),
    ]);
    // Those made already when the list opens; news that came first is newer.
    for (const id of all) projects?.voicing?.(id).then((now) => { if (live && now) setVoicing((v) => (v[id] ? v : { ...v, [id]: now })); }, () => undefined);
    return () => { live = false; offs.forEach((off) => off?.()); };
  }, [projects, ids]);

  const [sort, sortBy] = useSort("projects");
  const shown = sorted((rows ?? []).filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase())), sort, (r) => r.name, (r) => r.editedMs);
  return (
    <>
      <Glow />
      <h1 className="sr">Projects</h1>
      {/* The buttons level with Search (Jakub, 22 Dec 20:18). */}
      <div className="under-head">
        <SearchField label="Search projects" value={query} onChange={setQuery} disabled={!rows?.length} />
        {importFile && <button type="button" className="btn" disabled={!!working || !!listError} onClick={importFile}><Icon name="import" />Import project</button>}
        <button type="button" className="btn pri" disabled={!projects || !picker || !!listError} onClick={() => setAdding(true)}><Icon name="plus" />New project</button>
      </div>
      <div className="list-drop">
      <div className="scroll">
        <div className="card table">
          <div className="th" style={grid}>
            <span style={{ position: "relative" }}><SortHead by="name" title="Name" sort={sort} onSort={sortBy} /><NameResize value={nameWidth} onChange={setNameWidth} /></span>
            <span className="c-num">Characters</span><span className="c-num">Lines</span><span className="c-mid">Length</span><span className="c-num">Size</span><span className="c-mid"><SortHead by="date" title="Edited" sort={sort} onSort={sortBy} /></span><span />
          </div>
          {listError && <Empty icon="folder" title="Can't list projects">{listError}</Empty>}
          {!listError && rows !== null && rows.length === 0 && (
            <Empty icon="projects" title="No projects yet">A project is one video your party dubs together. Press New project to start one.</Empty>
          )}
          {!listError && !!rows?.length && !shown.length && <Empty icon="search">No projects with “{query.trim()}”</Empty>}
        {shown.map((p) => (
          <Row key={p.id} p={p} a={actions} projects={projects} stopping={isStopping(p)} grid={grid} voicing={voicing[p.id] ?? null} recorded={p.id === recorded}
            onVoices={actions.regenerate && (() => setAskVoices(p))} onMenu={(x, y) => setMenu({ p, x, y })} />
        ))}
        </div>
      </div>
      {over && canDrop && <div className="drop" data-over><Icon name="import" size={36} /><span className="b">Drop a project file here</span></div>}
      </div>
      <StatusBar messages={working ? [message("work", working), models]
        : [models, saved !== null && message("ok", <SavedTo saved={saved} show={projects?.showFile && ((f) => projects.showFile!(f))} />), message(statusBad ? "err" : "ok", status)]} />
      {menu && menuFor && <Menu label={`${menuFor.name} actions`} at={menu} items={menuItems(menuFor, actions, isStopping(menuFor), menuFor.state === "ready" && !!voicing[menuFor.id], menuFor.id === recorded)} onClose={() => setMenu(null)} />}
      {adding && picker && projects && (
        <NewProjectDialog picker={picker} speech={speech} preview={projects ? (p) => projects.preview(p) : undefined} previewAt={projects.previewAt && ((p, ms) => projects.previewAt!(p, ms))}
          lookLink={projects ? (t) => projects.lookLink(t) : undefined} readClipboard={clipboard?.read ? () => clipboard.read!() : undefined}
          createFromLink={async (part, name, hints) => { setStatus(""); await answer(null, () => projects!.createFromLink(part, name, hints)); }} onClose={() => setAdding(false)}
          create={async (path, name, hints, part) => { setStatus(""); await answer(null, () => projects.create(path, name, hints, part)); }} />
      )}
      {renaming && projects && (
        <NameDialog title={`Rename ${renaming.name}`} label="Name" value={renaming.name} yes="Rename" onClose={() => setRenaming(null)}
          save={async (name) => { put(await projects.rename(renaming.id, name)); }} />
      )}
      {asking[0] && (
        <ConfirmDialog kind="ask" title={["", asking[0].name, " is already in Projects"]} yes="Import again" no="Cancel"
          onYes={() => answerAsking(true)} onNo={() => answerAsking(false)}>
          Importing it again adds another copy. The one in Projects stays as it is.
        </ConfirmDialog>
      )}
      {askVoices && <AskVoices onNo={() => setAskVoices(null)} onYes={() => { setAskVoices(null); void makeVoices(askVoices); }} />}
      {replacing && (
        <RegenerateDialog name={replacing.p.name} all={replacing.all} find={replacing.find} speech={speech} onClose={() => setReplacing(null)}
          onRegenerate={(find) => { const { p, all } = replacing; setReplacing(null); void run(() => projects!.regenerateLines!(p.id, all, find)); }} />
      )}
      {removing && (
        <ConfirmDialog kind="delete" title={["Delete ", removing.name, "?"]} yes="Delete project" no="Cancel"
          onYes={() => void remove(removing)} onNo={() => setRemoving(null)}>
          This deletes the project's folder with its copy of the video. The video you picked stays where it is.
        </ConfirmDialog>
      )}
    </>
  );
}

/** A picture from the start of the video, once there's a playback copy. */
function Thumb({ p, projects }: { p: Project; projects?: ProjectsPort }) {
  const [src, setSrc] = useState<string | null>(null);
  // Asked again when the state changes: the picture can't be taken until the playback copy is done.
  const copied = p.state === "ready" || p.state === "finding";
  useEffect(() => {
    if (!copied || !projects) return;
    let live = true;
    projects.pictureUrl(p.id).then((u) => live && setSrc(u), () => undefined);
    return () => { live = false; };
  }, [copied, p.state, projects, p.id]);
  return (
    <span className="thumb-box" data-loading={busy(p) || undefined}>
      {src ? <img className="thumb" src={src} alt="" onError={() => setSrc(null)} /> : <span className="thumb" />}
      {busy(p) && <span className="thumb-spin"><Icon name="working" /></span>}
    </span>
  );
}

function Row({ p, a, projects, onMenu, onVoices, stopping = false, grid = COLS, voicing = null, recorded = false }: {
  p: Project; a: ProjectActions; projects?: ProjectsPort; onMenu: (x: number, y: number) => void; /** Asks whether to make its voices again. */ onVoices?: () => void; stopping?: boolean; grid?: React.CSSProperties; voicing?: Voicing | null; recorded?: boolean;
}) {
  const making = p.state === "ready" && voicing !== null;
  const work = stopping ? "Stopping…" : p.state === "downloading" ? "Downloading from YouTube…" : p.state === "copying" ? "Copying files…" : p.state === "finding" ? stepName(p.step)
    : making ? stepName(voicing.step ?? "takes") : null;
  const bad = p.state === "unreadable" ? { is: "failed" as const, text: "Can't read this video" }
    : p.state === "ready" && p.error ? { is: "failed" as const, text: p.error }
    : p.state === "unfinished" ? { is: "unfinished" as const, text: p.error === "Stopped" ? undefined : p.error || undefined }
    : p.state === "ready" && p.needsVoices ? { is: "voices" as const } : null;
  const copying = busy(p) || making;
  const percent = making ? voicing.percent : p.percent ?? 0;
  return (
    <div className="tr" style={grid} data-project={p.id} data-open={p.state === "ready" || undefined}
      onContextMenu={(e) => { e.preventDefault(); onMenu(e.clientX, e.clientY); }}
      onDoubleClick={(e) => { if (p.state === "ready" && !making && !recorded && bothClicks(e) && !(e.target as HTMLElement).closest("button")) a.edit(p); }}>
      <span className="cell-name">
        <Thumb p={p} projects={projects} />
        <span className="col">
          <span data-name className="b cut" title={p.name}>{p.name}</span>
          {work ? <span className="lbl cut">{work}</span> : bad && (bad.is === "voices" && onVoices && !recorded
            ? <button type="button" className="note-btn" onClick={onVoices}><Status small {...bad} /></button> : <Status small {...bad} />)}
        </span>
      </span>
      <span className="mono c-num" data-count="characters">{p.characters ?? ""}</span>
      <span className="mono c-num" data-count="lines">{p.lines ?? ""}</span>
      <span className="mono c-mid">{length(p.lengthMs)}</span>
      <span className="mono c-num" data-size>{size(p.sizeBytes)}</span>
      {/* The same colour as the other columns (Jakub, 21 Dec 03:40). */}
      {!copying && <span className="c-mid" data-edited>{dateTime(p.editedMs)}</span>}
      {/* While it's worked on, the progress takes the Edited column too, so the buttons keep their size (Jakub, 17 Dec 14:57). */}
      <span className="cell-act tight" style={{ gridColumn: copying ? "6 / 8" : undefined }}>
        {copying && (
          <span className="cell-busy">
            <span className="mono" data-percent>{percent}%</span>
            <span className="bar-live"><progress max={100} value={percent} aria-label={work ?? ""} /></span>
          </span>
        )}
        {copying && (
          <button type="button" className="tp" aria-label={`Stop ${p.name}`} title={stopping ? "Stopping…" : "Stop"} disabled={stopping} onClick={() => a.stop(p)}><Icon name="stop" /></button>
        )}
        {p.state === "ready" && (
          <button type="button" className="tp" aria-label={`Edit ${p.name}`} title={making ? "Edit it once its voices are made" : recorded ? "Edit it once the recording ends" : "Edit"} disabled={making || recorded} onClick={() => a.edit(p)}><Icon name="edit" /></button>
        )}
        {p.state === "unfinished" && (
          <button type="button" className="tp" aria-label={`Try again ${p.name}`} title="Try again" onClick={() => a.retry(p)}><Icon name="retry" /></button>
        )}
        <button type="button" className="tp" aria-label={`Delete ${p.name}`} title={making ? "Delete it once its voices are made" : copying ? "Delete it once its lines are found" : recorded ? "Delete it once the recording ends" : "Delete"}
          disabled={copying || recorded} onClick={() => a.remove(p)}><Icon name="trash" /></button>
        <button type="button" className="tp" aria-label={`More for ${p.name}`} aria-haspopup="menu" title="More"
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.right - 210, r.bottom + 4); }}><Icon name="more" /></button>
      </span>
    </div>
  );
}
