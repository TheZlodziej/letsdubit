import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import { Menu, type MenuItem } from "../../components/Menu";
import { NameDialog } from "../../components/NameDialog";
import { Notices, SavedTo, errorItems } from "../../components/Notices";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import type { ClipboardPort, PickerPort, Project, ProjectsPort, SpeechPort, VoicesStep } from "../../ports";
import { stepName } from "../speech/steps";
import { dateTime, length, size } from "./format";
import { NewProjectDialog } from "./NewProjectDialog";

// The name keeps room for a few words when the window is narrow (DUB-18: names vanished).
/** The Name column: flexible until it's resized, then that width, kept (Jakub, 17 Dec 15:11). */
const NAME_WIDTH = "letsdubit.projects.nameWidth";
const NAME_MIN = 160, NAME_MAX = 900;
const savedName = () => { const n = Number(localStorage.getItem(NAME_WIDTH)); return n >= NAME_MIN && n <= NAME_MAX ? n : null; };
export const cols = (name: number | null) => ({ gridTemplateColumns: `${name ? `minmax(160px, ${name}px)` : "minmax(160px, 2.4fr)"} 80px 48px 64px 72px 128px ${name ? "minmax(102px, 1fr)" : "102px"}`, columnGap: 12 });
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
      onPointerUp={() => { start.current = null; }}
      onKeyDown={(e) => {
        const d = e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0;
        if (!d) return;
        e.preventDefault();
        onChange(clamp((value ?? e.currentTarget.parentElement!.getBoundingClientRect().width) + d));
      }} />
  );
}

/** What each project offers, for its row, its ⋯ button and right-click. */
export interface ProjectActions {
  edit: (p: Project) => void;
  host: (p: Project) => void;
  rename: (p: Project) => void;
  reveal: (p: Project) => void;
  retry: (p: Project) => void;
  remove: (p: Project) => void;
  stop: (p: Project) => void;
  /** Export project (DUB-52), where the platform can write project files. */
  exportFile?: (p: Project) => void;
}

/** Downloading or finding lines: long, so they can be stopped (the copy itself is short). */
const stoppable = (p: Project) => p.state === "downloading" || p.state === "finding";

/** Making the playback copy or finding lines: it can't be edited, renamed or deleted yet. */
type Voicing = { percent: number; step: VoicesStep };
const busy = (p: Project) => p.state === "downloading" || p.state === "copying" || p.state === "finding";

export function menuItems(p: Project, a: ProjectActions, stopping = false, making = false): MenuItem[] {
  const ready = p.state === "ready";
  // Nor deleted while its voices are made (DUB-63).
  const copying = busy(p) || making;
  // Always Edit, Rename, then the rest, then Reveal in File Explorer (Jakub, 20 Dec 13:54), then Delete
  // alone after the divider (Jakub, 20 Dec 21:05).
  return [
    ...(ready ? [{ label: "Edit", icon: "edit" as const, onSelect: () => a.edit(p) }] : []),
    { label: "Rename", icon: "rename", onSelect: () => a.rename(p), disabled: copying },
    ...(ready ? [{ label: "Host party", icon: "users" as const, onSelect: () => a.host(p) }] : []),
    ...(p.state === "unfinished" ? [{ label: "Try again", icon: "redo" as const, onSelect: () => a.retry(p) }] : []),
    ...(stoppable(p) ? [{ label: stopping ? "Stopping…" : "Stop", icon: "close" as const, onSelect: () => a.stop(p), disabled: stopping }] : []),
    ...(ready && a.exportFile ? [{ label: "Export project", icon: "upload" as const, onSelect: () => a.exportFile!(p) }] : []),
    { label: "Reveal in File Explorer", icon: "folder", onSelect: () => a.reveal(p) },
    { label: "Delete", icon: "trash", onSelect: () => a.remove(p), disabled: copying, danger: true },
  ];
}

/** H1 Projects: New project imports a video; each row shows its playback copy's progress. */
export function ProjectsView({ projects, picker, speech, clipboard, onHost, onEdit }: {
  projects?: ProjectsPort; picker?: PickerPort; speech?: SpeechPort; clipboard?: ClipboardPort; onHost: (p: Project) => void; onEdit: (p: Project) => void;
}) {
  const [rows, setRows] = useState<Project[] | null>(null);
  const [status, setStatus, statusBad] = useNote();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Project | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [menu, setMenu] = useState<{ p: Project; x: number; y: number } | null>(null);
  const [nameWidth, setNameWidthNow] = useState(savedName);
  const setNameWidth = (w: number) => { setNameWidthNow(w); localStorage.setItem(NAME_WIDTH, String(w)); };
  const grid = cols(nameWidth);
  // Stopping can take a few seconds (whisper stops between steps): say so at once (Jakub, 17 Dec 15:09).
  const [stopping, setStopping] = useState<string[]>([]);
  // Export and import take a while with a long video: what runs stays in the status bar until it's done (DUB-52).
  const [working, setWorking] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    setStopping((ids) => (ids.some((id) => !rows?.find((r) => r.id === id && stoppable(r))) ? ids.filter((id) => rows?.find((r) => r.id === id && stoppable(r))) : ids));
  }, [rows]);

  // Events heard for each project: a command's answer is older than any event that came first
  // (the desktop starts the work before it answers), so it mustn't replace them.
  const heard = useRef(new Map<string, number>());
  useEffect(() => {
    if (!projects) return setRows([]);
    let live = true;
    const stop = projects.subscribe((p) => { if (!live) return; heard.current.set(p.id, (heard.current.get(p.id) ?? 0) + 1); put(p); });
    projects.list().then((l) => live && setRows(l), (e) => live && setStatus(`Can't list projects: ${String(e)}`, PROBLEM_MS));
    return () => { live = false; stop(); };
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
  const importOne = (path: string, again = false) => long(`Importing ${path.split(/[\\/]/).pop()}…`, async () => {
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
  const actions: ProjectActions = {
    edit: onEdit,
    host: onHost,
    rename: setRenaming,
    reveal: (p) => void run(() => projects!.reveal(p.id)),
    retry: (p) => void run(() => answer(p.id, () => projects!.retry(p.id))),
    stop: (p) => { setStopping((ids) => (ids.includes(p.id) ? ids : [...ids, p.id])); void run(() => projects!.stop(p.id)); },
    remove: setRemoving,
    exportFile,
  };
  const remove = (p: Project) => run(async () => {
    setRemoving(null);
    await projects!.remove(p.id);
    setRows((all) => all!.filter((r) => r.id !== p.id));
    setStatus(`Deleted ${p.name}`);
  });

  // The voices made again after a Save in the editor, or as an older project is updated, go on in the background:
  // each row shows how far (Jakub, 21 Dec 03:40: "Add loading state in the projects list").
  const [voicing, setVoicing] = useState<Record<string, Voicing>>({});
  const ids = (rows ?? []).map((r) => r.id).join("\n");
  useEffect(() => {
    const offs = ids.split("\n").filter(Boolean).flatMap((id) => [
      projects?.onVoicesProgress?.(id, (percent, step) => setVoicing((v) => ({ ...v, [id]: { percent, step } }))),
      projects?.onOriginals?.(id, () => setVoicing((v) => { const { [id]: _, ...rest } = v; return rest; })),
    ]);
    return () => offs.forEach((off) => off?.());
  }, [projects, ids]);

  // Newest edited first, as the saved list comes back after a restart.
  const shown = (rows ?? [])
    .filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.editedMs - a.editedMs);
  return (
    <>
      <h1 className="phd">Projects</h1>
      <div className="toolbar">
        <div style={{ position: "relative", width: 260 }}>
          <span style={{ position: "absolute", left: 8, top: 7, color: "var(--muted)" }}><Icon name="search" /></span>
          <input className="fld" type="search" aria-label="Search projects" placeholder="Search" style={{ paddingLeft: 30 }}
            value={query} onChange={(e) => setQuery(e.target.value)} disabled={!rows?.length} />
        </div>
        <span style={{ flex: 1 }} />
        {importFile && <button type="button" className="btn" disabled={!!working} onClick={importFile}><Icon name="download" />Import project</button>}
        <button type="button" className="btn pri" disabled={!projects || !picker} onClick={() => setAdding(true)}><Icon name="plus" />New project</button>
      </div>
      <div className="th" style={grid}>
        <span style={{ position: "relative" }}>Name<NameResize value={nameWidth} onChange={setNameWidth} /></span>
        <span className="c-num">Characters</span><span className="c-num">Lines</span><span className="c-mid">Length</span><span className="c-num">Size</span><span className="c-mid">Edited</span><span />
      </div>
      <div style={{ flex: 1, overflow: "auto" }}>
        {rows !== null && rows.length === 0 && (
          <div className="empty">
            <strong>No projects yet</strong>
            <span>A project is one video your party dubs together. Press New project to start one.</span>
          </div>
        )}
        {shown.map((p) => (
          <Row key={p.id} p={p} a={actions} projects={projects} stopping={stopping.includes(p.id)} grid={grid} voicing={voicing[p.id] ?? null}
            onMenu={(x, y) => setMenu({ p, x, y })} />
        ))}
      </div>
      {(status || working || saved) && (
        <footer className="footer">
          <div role="status" className="footer-status">
            <Notices items={working ? [working] : [saved && <SavedTo saved={saved} show={projects?.showFile && ((f) => projects.showFile!(f))} />, ...(statusBad ? errorItems(status) : [status])]} />
          </div>
        </footer>
      )}
      {menu && <Menu label={`${menu.p.name} actions`} at={menu} items={menuItems(menu.p, actions, stopping.includes(menu.p.id), menu.p.state === "ready" && !!voicing[menu.p.id])} onClose={() => setMenu(null)} />}
      {adding && picker && projects && (
        <NewProjectDialog picker={picker} speech={speech} preview={projects ? (p) => projects.preview(p) : undefined}
          lookLink={projects ? (t) => projects.lookLink(t) : undefined} readClipboard={clipboard?.read ? () => clipboard.read!() : undefined}
          createFromLink={async (part, name, hints) => { setStatus(""); await answer(null, () => projects!.createFromLink(part, name, hints)); }} onClose={() => setAdding(false)}
          create={async (path, name, hints, part) => { setStatus(""); await answer(null, () => projects.create(path, name, hints, part)); }} />
      )}
      {renaming && projects && (
        <NameDialog title={`Rename ${renaming.name}`} label="Name" value={renaming.name} yes="Rename" onClose={() => setRenaming(null)}
          save={async (name) => { put(await projects.rename(renaming.id, name)); }} />
      )}
      {asking[0] && (
        <ConfirmDialog title={`${asking[0].name} is already in Projects`} yes="Import again" no="Cancel"
          onYes={() => answerAsking(true)} onNo={() => answerAsking(false)}>
          Importing it again adds another copy. The one in Projects stays as it is.
        </ConfirmDialog>
      )}
      {removing && (
        <ConfirmDialog title={`Delete ${removing.name}?`} yes="Delete project" no="Cancel"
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
      {busy(p) && <span className="thumb-spin" aria-hidden />}
    </span>
  );
}

function Row({ p, a, projects, onMenu, stopping = false, grid = COLS, voicing = null }: {
  p: Project; a: ProjectActions; projects?: ProjectsPort; onMenu: (x: number, y: number) => void; stopping?: boolean; grid?: React.CSSProperties; voicing?: Voicing | null;
}) {
  const making = p.state === "ready" && voicing !== null;
  const work = stopping ? "Stopping…" : p.state === "downloading" ? "Downloading from YouTube…" : p.state === "copying" ? "Copying files…" : p.state === "finding" ? stepName(p.step)
    : making ? stepName(voicing.step) : null;
  const note = work ? [work, "var(--muted)"]
    : p.state === "unreadable" ? ["Can't read this video", "var(--rec-text)"]
    : p.state === "ready" && p.error ? [p.error, "var(--rec-text)"]
    : p.state === "unfinished" ? [p.error || "Unfinished: try again", "var(--warn)"] : null;
  const copying = busy(p) || making;
  const percent = making ? voicing.percent : p.percent ?? 0;
  return (
    <div className="tr" style={grid} data-project={p.id}
      onContextMenu={(e) => { e.preventDefault(); onMenu(e.clientX, e.clientY); }}
      onDoubleClick={(e) => { if (p.state === "ready" && !(e.target as HTMLElement).closest("button")) a.edit(p); }}>
      <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        <Thumb p={p} projects={projects} />
        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <span data-name title={p.name} style={{ fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
          {note && <span style={{ fontSize: 12, color: note[1] }}>{note[0]}</span>}
        </span>
      </span>
      <span className="mono c-num" data-count="characters" style={{ color: "var(--text-2)" }}>{p.characters ?? ""}</span>
      <span className="mono c-num" data-count="lines" style={{ color: "var(--text-2)" }}>{p.lines ?? ""}</span>
      <span className="mono c-mid" style={{ color: "var(--text-2)" }}>{length(p.lengthMs)}</span>
      <span className="mono c-num" data-size style={{ color: "var(--text-2)" }}>{size(p.sizeBytes)}</span>
      {/* The same colour as the other columns (Jakub, 21 Dec 03:40). */}
      {!copying && <span className="c-mid" data-edited style={{ color: "var(--text-2)" }}>{dateTime(p.editedMs)}</span>}
      {/* While it's worked on, the progress takes the Edited column too, so the buttons keep their size (Jakub, 17 Dec 14:57). */}
      <span style={{ display: "flex", gap: 6, justifyContent: "flex-end", alignItems: "center", gridColumn: copying ? "6 / 8" : undefined }}>
        {p.state === "ready" && (
          <button type="button" className="tp" aria-label={`Edit ${p.name}`} title="Edit" onClick={() => a.edit(p)}><Icon name="edit" /></button>
        )}
        {copying && (
          <span style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0, color: "var(--primary)" }}>
            <span className="mono" data-percent style={{ width: 36 }}>{percent}%</span>
            <progress max={100} value={percent} aria-label={work ?? ""} style={{ flex: 1 }} />
          </span>
        )}
        {stoppable(p) && (
          <button type="button" className="tp" aria-label={`Stop ${p.name}`} title={stopping ? "Stopping…" : "Stop"} disabled={stopping} onClick={() => a.stop(p)}><Icon name="close" /></button>
        )}
        {/* The Stop button's place, kept while the playback copy is made, so the bar doesn't change width (Jakub, 17 Dec 15:09). */}
        {p.state === "copying" && <span aria-hidden="true" data-slot="stop" style={{ width: 30, flexShrink: 0 }} />}
        {p.state === "unfinished" && (
          <button type="button" className="tp" aria-label={`Try again ${p.name}`} title="Try again" onClick={() => a.retry(p)}><Icon name="redo" /></button>
        )}
        <button type="button" className="tp" aria-label={`Delete ${p.name}`} title={making ? "Delete it once its voices are made" : copying ? "Delete it once its lines are found" : "Delete"}
          disabled={copying} onClick={() => a.remove(p)}><Icon name="trash" /></button>
        <button type="button" className="tp" aria-label={`More for ${p.name}`} aria-haspopup="menu" title="More"
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.right - 210, r.bottom + 4); }}><Icon name="more" /></button>
      </span>
    </div>
  );
}
