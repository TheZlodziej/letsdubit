import { useEffect, useRef, useState, type RefObject } from "react";
import { AskVoices } from "../../components/AskVoices";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import { Menu, under, type MenuItem, type MenuPlace } from "../../components/Menu";
import { useKept, type Kept } from "../../components/kept";
import { found } from "../../components/search";
import { nextRow } from "../../components/nextRow";
import { NameDialog } from "../../components/NameDialog";
import { Empty } from "../../components/Empty";
import { bothClicks } from "../../components/doubleClick";
import { SearchField } from "../../components/Field";
import { NameResize, nameColumns, useNameWidth } from "../../components/NameColumn";
import { SortHead, sorted, useSort } from "../../components/SortHead";
import { Glow } from "../../components/Glow";
import { Status } from "../../components/Status";
import { SavedTo, StatusBar, message } from "../../components/StatusBar";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import type { Voicing } from "../../components/useVoicing";
import { revealLabel } from "../../components/fileManager";
import { PROJECT_FILE_EXTENSION, type ClipboardPort, type FindHints, type PickerPort, type Project, type ProjectsPort, type SpeechPort } from "../../ports";
import { DETECT } from "../speech/FindOptions";
import { ModelsDownload } from "../speech/ModelsDownload";
import { useModelDownload } from "../speech/useModelDownload";
import { stepName } from "../speech/steps";
import { EMPTY, type Draft } from "./draft";
import { dateTime, fileName, isVideo, length, shortFile, size } from "./format";
import { useNotify } from "../notifications/NotifyContext";
import { NewProjectDialog } from "./NewProjectDialog";
import { RegenerateDialog } from "./RegenerateDialog";
import { t, tAround, reason, reasonAlone } from "../../language";

/** Each as wide as the longest thing it holds. */
export const cols = (name: number | null) => nameColumns(name, [64, 44, 60, 60, 126]);
export const COLS = cols(null);
// Numbers sit right, words left, the length in the middle (Jakub, 17 Dec 15:11).

/** The same while the window is small, without Characters and Lines (DUB-222). */
const narrow = (name: number | null) => ({ ["--narrow"]: nameColumns(name, [60, 60, 126]).gridTemplateColumns }) as React.CSSProperties;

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

/** What a notification says failed on another page, with the reason under it. */
const AWAY: Record<string, string> = { "projects.cant_import": "projects.import_failed", "projects.cant_export": "projects.export_failed" };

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
    ...(ready ? [{ label: t("common.edit"), icon: "edit" as const, onSelect: () => a.edit(p), disabled: making || recorded }] : []),
    { label: t("common.rename"), icon: "rename", onSelect: () => a.rename(p), disabled: copying },
    ...(ready ? [{ label: t("projects.play"), icon: "play-tab" as const, onSelect: () => a.host(p), disabled: !playable }] : []),
    ...(ready && a.regenerate ? [{ label: t("projects.regenerate"), icon: "retry" as const, disabled: making || recorded, items: [
      { label: t("projects.all"), icon: "retry" as const, onSelect: () => a.regenerate!(p, "all") },
      { label: t("projects.both"), icon: "users" as const, onSelect: () => a.regenerate!(p, "lines") },
      { label: t("projects.voices"), icon: "volume" as const, onSelect: () => a.regenerate!(p, "voices") },
    ] }] : []),
    ...(p.state === "unfinished" ? [{ label: t("common.try_again"), icon: "retry" as const, onSelect: () => a.retry(p) }] : []),
    ...(busy(p) || making ? [{ label: stopping ? t("common.stopping") : t("common.stop"), icon: "stop" as const, onSelect: () => a.stop(p), disabled: stopping, danger: true }] : []),
    ...(ready && a.exportFile ? [{ label: t("projects.export"), icon: "export" as const, onSelect: () => a.exportFile!(p), disabled: !playable }] : []),
    { label: revealLabel(), icon: "folder", onSelect: () => a.reveal(p) },
    { label: t("common.delete"), icon: "trash", onSelect: () => a.remove(p), disabled: copying, danger: true },
  ];
}

/** H1 Projects: New project imports a video; each row shows its playback copy's progress. */
export function ProjectsView({ projects, recorded = () => false, onPacking, picker, speech, clipboard, onHost, onEdit, onList, kept, adding, onAdding, draft, onOpen }: {
  /** The search and the scroll position, while another page is open. */
  kept?: Kept;
  /** New project is open, and what is in it (DUB-173): both stay while another page is open. */
  adding: boolean; onAdding: (open: boolean) => void; draft: RefObject<Draft | null>;
  projects?: ProjectsPort;
  /** The ids of the projects there are, each time they change. */
  onList?: (ids: string[]) => void;
  /** The project the party is recording: it can't be changed until that ends (Jakub, 24 Dec). */
  recorded?: (p: Project) => boolean;
  /** The project whose project file is being made, null once it is: closing the app would stop it (DUB-219). */
  onPacking?: (name: string | null) => void;
  picker?: PickerPort; speech?: SpeechPort; clipboard?: ClipboardPort; onHost: (p: Project) => void; onEdit: (p: Project) => void;
  /** Opens one from any page, from the notification that it was imported. */
  onOpen?: (p: Project) => void;
}) {
  const [rows, setRows] = useState<Project[] | null>(null);
  const [status, setStatus, statusBad] = useNote();
  /** Why project files weren't imported or exported: each stays until it's closed or tried again (DUB-222). */
  const [failed, setFailed] = useState<{ name: string; text: string }[]>([]);
  const forgive = (name: string) => setFailed((all) => all.filter((f) => f.name !== name));
  // An import or export goes on when you open another page: a notification says how it ended (DUB-222).
  const notify = useNotify();
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  /** Why there is no list: its folder is missing or can't be read. */
  const [listError, setListError] = useState("");
  const { query, setQuery, scroll } = useKept(kept, listError ? null : rows && rows.length);
  const [removing, setRemoving] = useState<Project | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  // Finding the lines again replaces them: asked first (DUB-102).
  const [askVoices, setAskVoices] = useState<Project | null>(null);
  /** What was asked for without the models, done once they're here. */
  const [waiting, setWaiting] = useState<{ what: string; go: () => void } | null>(null);
  const [replacing, setReplacing] = useState<{ p: Project; all: boolean; find: FindHints } | null>(null);
  const [menu, setMenu] = useState<({ p: Project } & MenuPlace) | null>(null);
  // As it is now, not as it was when the menu opened.
  const menuFor = menu && (rows?.find((r) => r.id === menu.p.id) ?? menu.p);
  const [nameWidth, setNameWidth] = useNameWidth("projects");
  const grid = { ...cols(nameWidth), ...narrow(nameWidth) };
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
    }, (e) => { if (live) { missing = true; setListError(reasonAlone(e)); } });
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
  /** `cant`: what couldn't be done, a text with a {reason}. */
  const run = async (cant: string, name: string, what: () => Promise<void>) => {
    setStatus("");
    forgive(name);
    setSaved(null);
    try { await what(); } catch (e) {
      const away = AWAY[cant];
      if (!away) setStatus(t(cant, { name, reason: reason(e) }), PROBLEM_MS);
      else if (here.current) setFailed((all) => [{ name, text: t(cant, { name, reason: reason(e) }) }, ...all]);
      else notify({ kind: "err", title: t(away, { name }), text: reasonAlone(e), key: `file ${name}` });
    }
  };
  /** Runs a project file's export or import, saying `doing` until it's done. */
  const long = (doing: string, cant: string, name: string, what: () => Promise<void>) => run(cant, name, async () => {
    setWorking(doing);
    try { await what(); } finally { setWorking(null); }
  });
  const exportFile = projects?.exportFile && picker?.saveProjectFile ? (p: Project) => void run("projects.cant_export", p.name, async () => {
    const to = await picker.saveProjectFile!(p.name);
    if (!to) return;
    await long(t("projects.exporting", { name: p.name }), "projects.cant_export", p.name, async () => {
      onPacking?.(p.name);
      try {
        const file = await projects.exportFile!(p.id, to);
        if (here.current) setSaved(file);
        else notify({ kind: "ok", title: t("export.done", { name: p.name }), key: `file ${p.name}` });
      } finally { onPacking?.(null); }
    });
  }) : undefined;
  // A project already in Projects is asked about before it's imported again (Jakub, 20 Dec 13:51).
  const [asking, setAsking] = useState<{ path: string; name: string }[]>([]);
  const importOne = (path: string, again = false) => long(t("projects.importing", { name: shortFile(fileName(path)) }), "projects.cant_import", shortFile(fileName(path)), async () => {
    const got = await projects!.importFile!(path, again);
    if ("alreadyThere" in got) {
      if (here.current) setAsking((a) => [...a, { path, name: got.alreadyThere }]);
      else notify({ kind: "info", title: t("saved.text_in_projects", { name: got.alreadyThere }), key: `file ${path}`, to: "projects" });
      return;
    }
    const { project } = got;
    put(project);
    if (here.current) setStatus(t("projects.imported", { name: project.name }));
    else notify({ kind: "ok", title: t("projects.imported", { name: project.name }), key: `project ${project.id}`, action: onOpen && { label: t("common.open"), run: () => onOpen(project) } });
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
  const importFile = canImport && picker?.projectFile ? () => void run("projects.cant_pick", "", async () => {
    const path = await picker.projectFile!();
    if (path) await importFiles([path]);
  }) : undefined;
  // A project file opened from the file manager is imported here (DUB-52).
  const opened = useRef(importFiles);
  opened.current = importFiles;
  useEffect(() => (canImport && projects?.onOpened ? projects.onOpened((paths) => void opened.current(paths)) : undefined), [projects, canImport]);
  // Or dropped on the list (DUB-83), where a video opens New project (DUB-169), unless something runs or a dialog is open: New project takes the drop itself.
  const [over, setOver] = useState(false);
  const canDrop = canImport && !listError && !working && !adding && !renaming && !removing && !replacing && !askVoices && !waiting && !asking.length;
  const dropped = useRef((_: string[]) => {});
  dropped.current = (paths) => {
    if (!canDrop || !paths.length) return;
    const files = paths.filter(isProjectFile);
    const video = paths.find(isVideo);
    if (files.length) void importFiles(files);
    else if (video) {
      // What was kept of another video isn't this one's (DUB-217).
      const was = draft.current ?? EMPTY;
      draft.current = { ...was, name: was.video || was.linked ? "" : was.name, source: "file", linked: null, video: null, look: null, from: null, to: null, error: "", pending: video };
      onAdding(true);
    }
    else { setSaved(null); setStatus(t("projects.not_either", { name: fileName(paths[0]) }), PROBLEM_MS); }
  };
  useEffect(() => (canImport ? picker?.onFileDrag?.((d) => {
    setOver(d.kind === "over");
    if (d.kind === "drop") dropped.current(d.paths);
  }) : undefined), [picker, canImport]);
  const actions: ProjectActions = {
    edit: onEdit,
    host: onHost,
    rename: setRenaming,
    reveal: (p) => void run("projects.cant_reveal", p.name, () => projects!.reveal(p.id)),
    retry: (p) => withModels(t("projects.this_needs"), () => void run("projects.cant_retry", p.name, () => answer(p.id, () => projects!.retry(p.id)))),
    stop: (p) => { setStopping((ids) => (ids.includes(p.id) ? ids : [...ids, p.id])); void run("projects.cant_stop", p.name, () => projects!.stop(p.id)); },
    remove: setRemoving,
    exportFile,
    regenerate: projects?.regenerateVoices && projects.regenerateLines ? (p, what) => (what === "voices" ? makeVoices(p) : setReplacing({ p, all: what === "all", find: p.find ?? DETECT })) : undefined,
  };
  const remove = (p: Project) => run("projects.cant_delete", p.name, async () => {
    setRemoving(null);
    await projects!.remove(p.id);
    nextRow(p.id);
    setRows((all) => all!.filter((r) => r.id !== p.id));
    setStatus(t("projects.deleted", { name: p.name }));
  });

  // Started in New project, or on another screen (DUB-149).
  const downloading = useModelDownload(speech, adding || !!replacing || !!waiting);
  const [ready, setReady] = useState<boolean | null>(speech ? null : true);
  const loading = downloading !== null;
  /** Done once every model is here: their download covers Projects until then (DUB-177). */
  const withModels = (what: string, go: () => void) => { if (ready === false && speech) setWaiting({ what, go }); else go(); };
  useEffect(() => {
    let live = true;
    speech?.model().then((m) => live && setReady(m.ready), () => live && setReady(false));
    return () => { live = false; };
  }, [speech, adding, loading]);
  /** Closed by Escape or ✕ it opens again as it was, until the app closes (DUB-217). Cancel and Create start a new one. */
  const closeNew = (keep = false) => {
    const was = draft.current;
    // Only one that waits for the models is told when they're here.
    draft.current = keep && was ? { ...was, error: "", waited: was.waited && ready === false && !!speech?.running() } : null;
    onAdding(false);
  };
  const models = downloading !== null && message("work", t("projects.downloading", { percent: downloading }));

  // The voices are made in the background, also when that began in the editor: each row shows how far (Jakub, 21 Dec
  // 03:40: "Add loading state in the projects list").
  const [voicing, setVoicing] = useState<Record<string, Voicing>>({});
  useEffect(() => {
    const works = (id: string) => rows?.some((r) => r.id === id && (busy(r) || !!voicing[id]));
    setStopping((ids) => (ids.every(works) ? ids : ids.filter(works)));
  }, [rows, voicing]);
  const voiced = (id: string) => setVoicing((v) => { const { [id]: _, ...rest } = v; return rest; });
  const makeVoices = (p: Project) => withModels(t("projects.regenerating_needs"), () => void run("projects.cant_regenerate", p.name, async () => {
    setVoicing((v) => ({ ...v, [p.id]: { percent: 0 } }));
    try { await projects!.regenerateVoices!(p.id); } finally { voiced(p.id); }
  }));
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
  const shown = sorted((rows ?? []).filter((r) => found(query, r.name)), sort, (r) => r.name, (r) => r.editedMs);
  return (
    <>
      <Glow />
      <h1 className="sr">{t("projects.title")}</h1>
      {/* The buttons level with Search (Jakub, 22 Dec 20:18). */}
      <div className="under-head">
        <SearchField label={t("projects.search")} value={query} onChange={setQuery} disabled={!rows?.length} />
        {importFile && <button type="button" className="btn" disabled={!!working || !!listError} onClick={importFile}><Icon name="import" />{t("projects.import")}</button>}
        <button type="button" className="btn pri" disabled={!projects || !picker || !!listError} onClick={() => onAdding(true)}><Icon name="plus" />{t("projects.new")}</button>
      </div>
      <div className="list-drop">
      <div className="scroll" {...scroll}>
        <div className="card table">
          <div className="th" style={grid}>
            <span style={{ position: "relative" }}><SortHead by="name" title={t("common.name")} sort={sort} onSort={sortBy} /><NameResize value={nameWidth} onChange={setNameWidth} /></span>
            <span className="c-num" data-wide>{t("common.characters")}</span><span className="c-num" data-wide>{t("common.lines")}</span><span className="c-mid">{t("common.length")}</span><span className="c-num">{t("common.size")}</span><span className="c-mid"><SortHead by="date" title={t("projects.edited")} sort={sort} onSort={sortBy} /></span><span />
          </div>
          {listError && <Empty icon="folder" title={t("projects.list_title")}>{listError}</Empty>}
          {!listError && rows !== null && rows.length === 0 && (
            <Empty icon="projects" title={t("projects.none")}>{t("projects.none_text")}</Empty>
          )}
          {!listError && !!rows?.length && !shown.length && <Empty icon="search">{t("projects.none_with", { q: query.trim() })}</Empty>}
        {shown.map((p) => (
          <Row key={p.id} p={p} a={actions} projects={projects} stopping={isStopping(p)} grid={grid} voicing={voicing[p.id] ?? null} recorded={recorded(p)}
            onVoices={actions.regenerate && (() => setAskVoices(p))} onMenu={(at) => setMenu({ p, ...at })} />
        ))}
        </div>
      </div>
      {over && canDrop && <div className="drop" data-over><Icon name="import" size={36} /><span className="b">{t("projects.drop")}</span></div>}
      </div>
      <StatusBar messages={working ? [message("work", working), models]
        : [models, ...failed.map((f) => message("err", f.text, <button type="button" className="tp" aria-label={t("notes.dismiss")} title={t("notes.dismiss")} onClick={() => forgive(f.name)}><Icon name="close" /></button>)),
          saved !== null && message("ok", <SavedTo saved={saved} show={projects?.showFile && ((f) => projects.showFile!(f))} />), message(statusBad ? "err" : "ok", status)]} />
      {menu && menuFor && <Menu label={t("common.actions", { name: menuFor.name })} at={menu} items={menuItems(menuFor, actions, isStopping(menuFor), menuFor.state === "ready" && !!voicing[menuFor.id], recorded(menuFor))} onClose={() => setMenu(null)} />}
      {adding && !(ready === null && draft.current?.waited) && picker && projects && (
        <NewProjectDialog draft={draft} models={ready} onModels={() => setReady(true)} picker={picker} speech={speech} preview={projects ? (p) => projects.preview(p) : undefined} previewAt={projects.previewAt && ((p, ms) => projects.previewAt!(p, ms))}
          lookLink={projects ? (t) => projects.lookLink(t) : undefined} readClipboard={clipboard?.read ? () => clipboard.read!() : undefined}
          createFromLink={async (part, name, hints) => { setStatus(""); await answer(null, () => projects!.createFromLink(part, name, hints)); }} onClose={closeNew}
          create={async (path, name, hints, part) => { setStatus(""); await answer(null, () => projects.create(path, name, hints, part)); }} />
      )}
      {renaming && projects && (
        <NameDialog title={t("common.rename_name", { name: renaming.name })} label={t("common.name")} value={renaming.name} yes={t("common.rename")} onClose={() => setRenaming(null)}
          save={async (name) => { put(await projects.rename(renaming.id, name)); }} />
      )}
      {asking[0] && (
        <ConfirmDialog kind="ask" title={tAround("projects.already", "name", asking[0].name)} yes={t("projects.import_again")} no={t("common.cancel")}
          onYes={() => answerAsking(true)} onNo={() => answerAsking(false)}>
          {t("projects.again_text")}
        </ConfirmDialog>
      )}
      {askVoices && <AskVoices onNo={() => setAskVoices(null)} onYes={() => { setAskVoices(null); makeVoices(askVoices); }} />}
      {replacing && (
        <RegenerateDialog name={replacing.p.name} all={replacing.all} find={replacing.find} speech={speech} models={ready} onModels={() => setReady(true)} onClose={() => setReplacing(null)}
          onRegenerate={(find) => { const { p, all } = replacing; setReplacing(null); void run("projects.cant_regenerate", p.name, () => projects!.regenerateLines!(p.id, all, find)); }} />
      )}
      {waiting && speech && (
        <ModelsDownload speech={speech} what={waiting.what} onCancel={() => setWaiting(null)} onReady={() => { setReady(true); setWaiting(null); waiting.go(); }} />
      )}
      {removing && (
        <ConfirmDialog kind="delete" title={tAround("projects.delete_title", "name", removing.name)} yes={t("projects.delete_yes")} no={t("common.cancel")}
          onYes={() => void remove(removing)} onNo={() => setRemoving(null)}>
          {t("projects.delete_text")}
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
  p: Project; a: ProjectActions; projects?: ProjectsPort; onMenu: (at: MenuPlace) => void; /** Asks whether to make its voices again. */ onVoices?: () => void; stopping?: boolean; grid?: React.CSSProperties; voicing?: Voicing | null; recorded?: boolean;
}) {
  const making = p.state === "ready" && voicing !== null;
  const work = stopping ? t("common.stopping") : p.state === "downloading" ? t("projects.downloading_video") : p.state === "copying" ? t("projects.copying") : p.state === "finding" ? stepName(p.step)
    : making ? stepName(voicing.step ?? "takes") : null;
  const bad = p.state === "unreadable" ? { is: "failed" as const, text: t("projects.unreadable") }
    : p.state === "ready" && p.error ? { is: "failed" as const, text: reasonAlone(p.error) }
    : p.state === "unfinished" ? { is: "unfinished" as const, text: p.error && p.error !== "Stopped" ? reasonAlone(p.error) : undefined }
    : p.state === "ready" && p.needsVoices ? { is: "voices" as const }
    // Made from a video without sound, for example (DUB-222).
    : p.state === "ready" && p.characters === 0 ? { is: "empty" as const }
    : p.state === "ready" && p.unassigned ? { is: "unfinished" as const, text: t("projects.unassigned_lines", { n: p.unassigned }) } : null;
  const copying = busy(p) || making;
  const percent = making ? voicing.percent : p.percent ?? 0;
  return (
    <div className="tr" style={grid} data-project={p.id} data-open={p.state === "ready" || undefined}
      data-row={p.id} onContextMenu={(e) => { e.preventDefault(); onMenu({ x: e.clientX, y: e.clientY }); }}
      onDoubleClick={(e) => { if (p.state === "ready" && !making && !recorded && bothClicks(e) && !(e.target as HTMLElement).closest("button")) a.edit(p); }}>
      <span className="cell-name">
        <Thumb p={p} projects={projects} />
        <span className="col">
          <span data-name className="b cut" title={p.name}>{p.name}</span>
          {work ? <span className="lbl cut">{work}</span> : bad && (bad.is === "voices" && onVoices && !recorded
            ? <button type="button" className="note-btn" onClick={onVoices}><Status small {...bad} /></button> : <Status small {...bad} />)}
        </span>
      </span>
      <span className="mono c-num" data-count="characters" data-wide>{p.characters ?? ""}</span>
      <span className="mono c-num" data-count="lines" data-wide>{p.lines ?? ""}</span>
      <span className="mono c-mid">{length(p.lengthMs)}</span>
      <span className="mono c-num" data-size>{size(p.sizeBytes)}</span>
      {/* The same colour as the other columns (Jakub, 21 Dec 03:40). */}
      {!copying && <span className="c-mid" data-edited>{dateTime(p.editedMs)}</span>}
      {/* While it's worked on, the progress takes the Edited column too, so the buttons keep their size (Jakub, 17 Dec 14:57). */}
      <span className="cell-act tight" style={{ gridColumn: copying ? "-3 / -1" : undefined }}>
        {copying && (
          <span className="cell-busy">
            <span className="mono" data-percent>{percent}%</span>
            <span className="bar-live"><progress max={100} value={percent} aria-label={work ?? ""} /></span>
          </span>
        )}
        {copying && (
          <button type="button" className="tp danger" aria-label={t("common.stop_name", { name: p.name })} title={stopping ? t("common.stopping") : t("common.stop")} disabled={stopping} onClick={() => a.stop(p)}><Icon name="stop" /></button>
        )}
        {p.state === "ready" && (
          <button type="button" className="tp" aria-label={t("common.edit_name", { name: p.name })} title={making ? t("projects.edit_voices") : recorded ? t("projects.edit_recording") : t("common.edit")} disabled={making || recorded} data-why={making || recorded || undefined} onClick={() => a.edit(p)}><Icon name="edit" /></button>
        )}
        {p.state === "unfinished" && (
          <button type="button" className="tp" aria-label={t("common.try_again_with", { name: p.name })} title={t("common.try_again")} onClick={() => a.retry(p)}><Icon name="retry" /></button>
        )}
        <button type="button" className="tp" aria-label={t("common.delete_name", { name: p.name })} title={making ? t("projects.delete_voices") : copying ? t("projects.delete_lines") : recorded ? t("projects.delete_recording") : t("common.delete")}
          disabled={copying || recorded} data-why={copying || recorded || undefined} onClick={() => a.remove(p)}><Icon name="trash" /></button>
        <button type="button" className="tp" aria-label={t("common.more_name", { name: p.name })} aria-haspopup="menu" title={t("common.more")}
          onClick={(e) => onMenu(under(e.currentTarget))}><Icon name="more" /></button>
      </span>
    </div>
  );
}
