// Fields shared by Settings and the setup wizard (DUB-21), so the two stay in step.
import { useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { CopyValue } from "../../components/CopyValue";
import { Dialog, DialogProgress } from "../../components/Dialog";
import { FieldButton } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Marked, SettingRow, useLeftOut } from "../../components/SettingRow";
import type { ClipboardPort, MovableFolder, PickerPort, ProjectsPort, Theme, ThemeColours, VideosPort } from "../../ports";
import { ThemePreview } from "./ThemePreview";

export const THEMES: [Theme, string][] = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];
const NO_COLOURS: ThemeColours = { light: {}, dark: {} };

/** Theme: System, Light or Dark, each with a small picture of the app. */
export function ThemeField({ theme, onTheme, colours = NO_COLOURS }: { theme: Theme; onTheme: (t: Theme) => void; colours?: ThemeColours }) {
  const out = useLeftOut("Theme", ...THEMES.map(([, n]) => n));
  return (
    <section className="set-part" hidden={out}>
      <h3 className="h2" id="s-theme"><Marked text="Theme" /></h3>
      <div role="radiogroup" aria-labelledby="s-theme" className="themes">
        {THEMES.map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={id === theme} onClick={() => onTheme(id)}>
            <ThemePreview theme={id} colours={colours} />
            <span className="row"><Icon name={id} /><Marked text={label} /></span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** What a folder field calls itself and the things it can take along. */
interface FolderWords {
  label: string;
  /** "1 project is", "2 projects are". */
  count: (n: number) => string;
  ask: string;
  move: string;
  moving: string;
  moved: string;
  cantMove: string;
  /** After Stop: "Your projects are still in" the old folder. */
  still: string;
}

const PROJECTS: FolderWords = {
  label: "Projects folder",
  count: (n) => (n === 1 ? "1 project is" : `${n} projects are`),
  ask: "Move your projects too?", move: "Move projects", moving: "Moving projects", moved: "Projects moved", cantMove: "Couldn't move the projects", still: "Your projects are still in",
};

const LIBRARY: FolderWords = {
  label: "Library folder",
  count: (n) => (n === 1 ? "1 dubbed video is" : `${n} dubbed videos are`),
  ask: "Move your dubbed videos too?", move: "Move videos", moving: "Moving videos", moved: "Videos moved", cantMove: "Couldn't move the videos", still: "Your dubbed videos are still in",
};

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
        note(`${w.label} changed`);
        return now;
      } catch (err) {
        note(`Couldn't change the ${w.label.toLowerCase()}: ${String(err)}`, true);
        return null;
      }
    }
    const from = await store.folder().catch(() => "the old folder");
    setMoving({ words: w, percent: 0 });
    setStopping(false);
    stop.current = new AbortController();
    try {
      const { left } = await store.moveFolder(to, (percent) => setMoving({ words: w, percent }), stop.current.signal);
      if (left) note(`${w.moved}, but some old files are still in ${from}`, true);
      else note(w.moved);
      return to;
    } catch (err) {
      if (String(err) === "Stopped") note(`Stopped. ${w.still} ${from}`);
      else note(`${w.cantMove}: ${String(err)}`, true);
      return null;
    } finally {
      setMoving(null);
    }
  }

  const dialog = moving && (
    <Dialog kind="working" title={moving.words.moving} extra={<DialogProgress percent={moving.percent} label={moving.words.moving} />}
      // At 100% everything is copied and the old files are being deleted.
      actions={<button type="button" className="btn danger" disabled={stopping || moving.percent === 100}
        onClick={() => { setStopping(true); stop.current?.abort(); }}><Icon name="stop" />{stopping ? "Stopping…" : "Stop"}</button>} />
  );
  return { run, dialog };
}

interface FieldProps { picker?: PickerPort; clipboard?: ClipboardPort; note: Note; later?: Later }

/** Projects folder with Change, which can take the projects along (Jakub, 19 Dec); reports what happened through `note`. */
function FolderField({ projects, ...field }: { projects: ProjectsPort } & FieldProps) {
  const store = useMemo<MovableFolder>(() => ({
    folder: () => projects.folder(), setFolder: (p) => projects.setFolder(p), moveFolder: (p, f, s) => projects.moveFolder(p, f, s),
    // None can be moved from a folder that's missing (DUB-149), but another one can be picked.
    count: () => projects.list().then((l) => l.length, () => 0),
  }), [projects]);
  return <MovableFolderField store={store} words={PROJECTS} {...field} />;
}

/** Library folder with Change, which can take the dubbed videos along (DUB-59). Desktop only. */
function LibraryFolderField({ videos, ...field }: { videos: Required<VideosPort> } & FieldProps) {
  const store = useMemo<MovableFolder>(() => ({
    folder: () => videos.folder(), setFolder: (p) => videos.setFolder(p), moveFolder: (p, f, s) => videos.moveFolder(p, f, s),
    count: async () => (await videos.list()).length,
  }), [videos]);
  return <MovableFolderField store={store} words={LIBRARY} {...field} />;
}

/** Everything in Storage, for Settings and the setup wizard (`later`): Projects folder, and Library folder where there is one (desktop). */
export function StorageFields({ projects, videos, ...field }: { projects: ProjectsPort; videos?: VideosPort } & FieldProps) {
  return (
    <>
      <FolderField projects={projects} {...field} />
      {videos?.folder && videos.setFolder && videos.moveFolder && <LibraryFolderField videos={videos as Required<VideosPort>} {...field} />}
    </>
  );
}

function MovableFolderField({ store, words: w, picker, clipboard, note, later }: { store: MovableFolder; words: FolderWords } & FieldProps) {
  const [folder, setFolder] = useState("");
  /** The folder picked while there are things in the old one: move them too? */
  const [ask, setAsk] = useState<{ to: string; count: number } | null>(null);
  const { run, dialog } = useFolderChange(note);
  useEffect(() => { store.folder().then(setFolder); }, [store]);
  const shown = later?.changes.get(w)?.change.to ?? folder;

  const keep = (change: FolderChange | null) => {
    const changes = new Map(later!.changes);
    if (change) changes.set(w, { store, change }); else changes.delete(w);
    later!.onChanges(changes);
  };

  async function change() {
    try {
      const picked = await picker?.folder(w.label, shown);
      if (!picked || picked === shown) return;
      if (picked === folder) return keep(null);
      const count = await store.count();
      if (count) setAsk({ to: picked, count });
      else await use({ to: picked, move: false });
    } catch (err) {
      note(`Couldn't change the ${w.label.toLowerCase()}: ${String(err)}`, true);
    }
  }

  async function use(change: FolderChange) {
    setAsk(null);
    if (later) return keep(change);
    const now = await run(store, w, change);
    if (now !== null) setFolder(now);
  }

  return (
    <SettingRow name={w.label}>
      <CopyValue label={w.label} lead="folder" text={shown} clipboard={clipboard} note={note}>
        {picker && <FieldButton label={`Change ${w.label}`} text="Change" onClick={() => void change()} />}
      </CopyValue>
      {ask && (
        <ConfirmDialog kind="ask" title={w.ask} yes={w.move} no="Leave them"
          onYes={() => void use({ to: ask.to, move: true })} onNo={() => void use({ to: ask.to, move: false })} onCancel={() => setAsk(null)}>
          {`${w.count(ask.count)} in ${folder}.`}
        </ConfirmDialog>
      )}
      {dialog}
    </SettingRow>
  );
}
