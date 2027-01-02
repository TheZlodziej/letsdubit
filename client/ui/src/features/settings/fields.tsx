// Fields shared by Settings and the setup wizard (DUB-21), so the two stay in step.
import { useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { CopyValue } from "../../components/CopyValue";
import { Dialog, DialogProgress } from "../../components/Dialog";
import { FieldButton } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Marked, SettingRow, useLeftOut } from "../../components/SettingRow";
import type { ClipboardPort, MovableFolder, PickerPort, ProjectsPort, Theme, ThemeColours, VideosPort } from "../../ports";
import { Select } from "../../components/Select";
import { arrowsPick, radio } from "../../components/radios";
import { languages, setLanguage, useLanguage, t, reason } from "../../language";
import { ThemePreview } from "./ThemePreview";

export const THEMES: [Theme, string][] = [["system", "settings.system"], ["light", "settings.light"], ["dark", "settings.dark"]];
const NO_COLOURS: ThemeColours = { light: {}, dark: {} };

/** Theme: System, Light or Dark, each with a small picture of the app. */
export function ThemeField({ theme, onTheme, colours = NO_COLOURS }: { theme: Theme; onTheme: (t: Theme) => void; colours?: ThemeColours }) {
  const out = useLeftOut(t("find_words.theme"), t("settings.theme"), ...THEMES.map(([, n]) => t(n)));
  return (
    <section className="set-part" hidden={out}>
      <h3 className="h2" id="s-theme"><Marked text={t("settings.theme")} /></h3>
      <div role="radiogroup" aria-labelledby="s-theme" className="themes" onKeyDown={arrowsPick}>
        {THEMES.map(([id, label]) => (
          <button key={id} {...radio(id === theme)} onClick={() => onTheme(id)}>
            <ThemePreview theme={id} colours={colours} />
            <span className="row"><Icon name={id} /><Marked text={t(label)} /></span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** The app's language, shown as it's picked; who shows it keeps it, or puts the one before back. */
export function LanguageField({ id }: { id: string }) {
  return <Select id={id} value={useLanguage()} onChange={setLanguage} options={languages.map((l) => ({ value: l.code, label: l.name }))} />;
}

/** What a folder field calls itself and the things it can take along. */
interface FolderWords {
  /** How the texts about the folder begin, and those about what is in it ("settings.projects_folder_changed", "settings.videos_ask"). */
  folder: "projects_folder" | "library_folder";
  things: "projects" | "videos";
}

const PROJECTS: FolderWords = { folder: "projects_folder", things: "projects" };
const LIBRARY: FolderWords = { folder: "library_folder", things: "videos" };
const label = (w: FolderWords) => t(`settings.${w.folder}`);

type Note = (text: string, problem?: boolean) => void;

/** Another folder picked, and whether what is in the old one goes along. */
interface FolderChange { to: string; move: boolean }

/** Changes picked in the setup wizard, by the folder's words: they wait for Finish, so Cancel leaves both folders alone (DUB-145). */
export type LaterChanges = Map<FolderWords, { store: MovableFolder; change: FolderChange }>;
interface Later { changes: LaterChanges; onChanges: (c: LaterChanges) => void }

/**
 * Changes a folder, showing how far a move is, with Stop. `run` says through `note` how it went, and gives the folder
 * used from then on, or null when nothing changed.
 */
export function useFolderChange(note: Note) {
  const [moving, setMoving] = useState<{ words: FolderWords; percent: number } | null>(null);
  /** Ends the move that is running (DUB-68). */
  const stop = useRef<AbortController | null>(null);
  const [stopping, setStopping] = useState(false);

  async function run(store: MovableFolder, w: FolderWords, { to, move }: FolderChange): Promise<string | null> {
    if (!move) {
      try {
        const now = await store.setFolder(to);
        note(t(`settings.${w.folder}_changed`));
        return now;
      } catch (err) {
        note(t(`settings.${w.folder}_failed`, { reason: reason(err) }), true);
        return null;
      }
    }
    const from = await store.folder().catch(() => t("settings.old_folder"));
    setMoving({ words: w, percent: 0 });
    setStopping(false);
    stop.current = new AbortController();
    try {
      const { left } = await store.moveFolder(to, (percent) => setMoving({ words: w, percent }), stop.current.signal);
      if (left) note(`${t(`settings.${w.things}_moved`)} ${t("settings.old_files_left", { folder: from })}`, true);
      else note(t(`settings.${w.things}_moved`));
      return to;
    } catch (err) {
      if (String(err) === "Stopped") note(t(`settings.${w.things}_still`, { folder: from }));
      else note(t(`settings.${w.things}_move_failed`, { reason: reason(err) }), true);
      return null;
    } finally {
      setMoving(null);
    }
  }

  const dialog = moving && (
    <Dialog kind="working" title={t(`settings.${moving.words.things}_moving`)} extra={<DialogProgress percent={moving.percent} label={t(`settings.${moving.words.things}_moving`)} />}
      // At 100% everything is copied and the old files are being deleted.
      actions={<button type="button" className="btn danger" disabled={stopping || moving.percent === 100}
        onClick={() => { setStopping(true); stop.current?.abort(); }}><Icon name="stop" />{stopping ? t("common.stopping") : t("common.stop")}</button>} />
  );
  return { run, dialog };
}

interface FieldProps { picker?: PickerPort; clipboard?: ClipboardPort; note: Note; later?: Later }

/** Projects folder with Change, which can take the projects along (Jakub, 19 Dec); reports what happened through `note`. */
function FolderField({ projects, edited, ...field }: { projects: ProjectsPort; edited?: string } & FieldProps) {
  const store = useMemo<MovableFolder>(() => ({
    folder: () => projects.folder(), setFolder: (p) => projects.setFolder(p), moveFolder: (p, f, s) => projects.moveFolder(p, f, s),
    // None can be moved from a folder that's missing (DUB-149), but another one can be picked.
    count: () => projects.list().then((l) => l.length, () => 0),
  }), [projects]);
  return <MovableFolderField store={store} words={PROJECTS} refused={edited && t("settings.project_edited", { name: edited })} {...field} />;
}

/** Library folder with Change, which can take the dubbed videos along (DUB-59). Desktop only. */
function LibraryFolderField({ videos, ...field }: { videos: Required<VideosPort> } & FieldProps) {
  const store = useMemo<MovableFolder>(() => ({
    folder: () => videos.folder(), setFolder: (p) => videos.setFolder(p), moveFolder: (p, f, s) => videos.moveFolder(p, f, s),
    // Those exported to another folder stay there (DUB-222). None can be moved from a folder that's missing.
    count: () => videos.list().then((l) => l.filter((v) => v.inLibrary !== false).length, () => 0),
    elsewhere: () => videos.list().then((l) => l.filter((v) => v.inLibrary === false && !v.missing).length, () => 0),
  }), [videos]);
  return <MovableFolderField store={store} words={LIBRARY} {...field} />;
}

/** Everything in Storage, for Settings and the setup wizard (`later`): Projects folder, and Library folder where there is one (desktop). */
export function StorageFields({ projects, edited, videos, ...field }: { projects: ProjectsPort; edited?: string; videos?: VideosPort } & FieldProps) {
  return (
    <>
      <FolderField projects={projects} edited={edited} {...field} />
      {videos?.folder && videos.setFolder && videos.moveFolder && <LibraryFolderField videos={videos as Required<VideosPort>} {...field} />}
    </>
  );
}

/** `refused` says why the folder can't be changed now. */
function MovableFolderField({ store, words: w, refused, picker, clipboard, note, later }: { store: MovableFolder; words: FolderWords; refused?: string } & FieldProps) {
  const [folder, setFolder] = useState("");
  /** The folder picked while there are things in the old one: move them too? */
  const [ask, setAsk] = useState<{ to: string; count: number; elsewhere: number } | null>(null);
  const { run, dialog } = useFolderChange(note);
  useEffect(() => { store.folder().then(setFolder); }, [store]);
  const shown = later?.changes.get(w)?.change.to ?? folder;

  const keep = (change: FolderChange | null) => {
    const changes = new Map(later!.changes);
    if (change) changes.set(w, { store, change }); else changes.delete(w);
    later!.onChanges(changes);
  };

  async function change() {
    if (refused) return note(refused, true);
    try {
      const picked = await picker?.folder(label(w), shown);
      if (!picked || picked === shown) return;
      if (picked === folder) return keep(null);
      const count = await store.count();
      if (count) setAsk({ to: picked, count, elsewhere: await store.elsewhere?.() ?? 0 });
      else await use({ to: picked, move: false });
    } catch (err) {
      note(t(`settings.${w.folder}_failed`, { reason: reason(err) }), true);
    }
  }

  async function use(change: FolderChange) {
    setAsk(null);
    if (later) return keep(change);
    const now = await run(store, w, change);
    if (now !== null) setFolder(now);
  }

  return (
    <SettingRow name={label(w)} also={t(`find_words.${w.folder}`)}>
      <CopyValue label={label(w)} lead="folder" path text={shown} clipboard={clipboard} note={note}>
        {picker && <FieldButton label={t("settings.change_what", { what: label(w) })} text={t("common.change")} onClick={() => void change()} />}
      </CopyValue>
      {ask && (
        <ConfirmDialog kind="ask" title={t(`settings.${w.things}_ask`)} yes={t(`settings.${w.things}_move`)} no={t("settings.leave_them")}
          onYes={() => void use({ to: ask.to, move: true })} onNo={() => void use({ to: ask.to, move: false })} onCancel={() => setAsk(null)}>
          {t(`settings.${w.things}_in`, { n: ask.count, folder })}
          {ask.elsewhere > 0 && <><br /><br />{t("settings.videos_stay", { n: ask.elsewhere })}</>}
        </ConfirmDialog>
      )}
      {dialog}
    </SettingRow>
  );
}
