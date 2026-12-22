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

/** Projects folder with Change, which can take the projects along (Jakub, 19 Dec); reports what happened through `note`. */
function FolderField({ projects, picker, clipboard, note }: { projects: ProjectsPort; picker?: PickerPort; clipboard?: ClipboardPort; note: Note }) {
  const store = useMemo<MovableFolder>(() => ({
    folder: () => projects.folder(), setFolder: (p) => projects.setFolder(p), moveFolder: (p, f, s) => projects.moveFolder(p, f, s),
    count: async () => (await projects.list()).length,
  }), [projects]);
  return <MovableFolderField store={store} words={PROJECTS} picker={picker} clipboard={clipboard} note={note} />;
}

/** Library folder with Change, which can take the dubbed videos along (DUB-59). Desktop only. */
function LibraryFolderField({ videos, picker, clipboard, note }: { videos: Required<VideosPort>; picker?: PickerPort; clipboard?: ClipboardPort; note: Note }) {
  const store = useMemo<MovableFolder>(() => ({
    folder: () => videos.folder(), setFolder: (p) => videos.setFolder(p), moveFolder: (p, f, s) => videos.moveFolder(p, f, s),
    count: async () => (await videos.list()).length,
  }), [videos]);
  return <MovableFolderField store={store} words={LIBRARY} picker={picker} clipboard={clipboard} note={note} />;
}

/** Everything in Storage, for Settings and the setup wizard: Projects folder, and Library folder where there is one (desktop). */
export function StorageFields({ projects, videos, picker, clipboard, note }: { projects: ProjectsPort; videos?: VideosPort; picker?: PickerPort; clipboard?: ClipboardPort; note: Note }) {
  return (
    <>
      <FolderField projects={projects} picker={picker} clipboard={clipboard} note={note} />
      {videos?.folder && videos.setFolder && videos.moveFolder && (
        <LibraryFolderField videos={videos as Required<VideosPort>} picker={picker} clipboard={clipboard} note={note} />
      )}
    </>
  );
}

function MovableFolderField({ store, words: w, picker, clipboard, note }: { store: MovableFolder; words: FolderWords; picker?: PickerPort; clipboard?: ClipboardPort; note: Note }) {
  const [folder, setFolder] = useState("");
  /** The folder picked while there are things in the old one: move them too? */
  const [ask, setAsk] = useState<{ to: string; count: number } | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  /** Ends the move that is running (DUB-68). */
  const stop = useRef<AbortController | null>(null);
  const [stopping, setStopping] = useState(false);
  useEffect(() => { store.folder().then(setFolder); }, [store]);

  const failed = (err: unknown) => note(`Couldn't change the ${w.label.toLowerCase()}: ${String(err)}`, true);

  async function change() {
    try {
      const picked = await picker?.folder(w.label, folder);
      if (!picked || picked === folder) return;
      const count = await store.count();
      if (count) setAsk({ to: picked, count });
      else await use(picked);
    } catch (err) {
      failed(err);
    }
  }

  async function use(to: string) {
    setAsk(null);
    try {
      setFolder(await store.setFolder(to));
      note(`${w.label} changed`);
    } catch (err) {
      failed(err);
    }
  }

  async function move(to: string) {
    setAsk(null);
    setPercent(0);
    setStopping(false);
    stop.current = new AbortController();
    try {
      const { left } = await store.moveFolder(to, setPercent, stop.current.signal);
      setFolder(to);
      if (left) note(`${w.moved}, but some old files are still in ${folder}`, true);
      else note(w.moved);
    } catch (err) {
      if (String(err) === "Stopped") note(`Stopped. ${w.still} ${folder}`);
      else note(`${w.cantMove}: ${String(err)}`, true);
    } finally {
      setPercent(null);
    }
  }

  return (
    <SettingRow name={w.label}>
      <CopyValue label={w.label} lead="folder" text={folder} clipboard={clipboard} note={note}>
        {picker && <FieldButton label={`Change ${w.label}`} text="Change" onClick={() => void change()} />}
      </CopyValue>
      {ask && (
        <ConfirmDialog kind="ask" title={w.ask} yes="Leave them" no={w.move}
          onYes={() => void use(ask.to)} onNo={() => void move(ask.to)} onCancel={() => setAsk(null)}>
          {`${w.count(ask.count)} in ${folder}.`}
        </ConfirmDialog>
      )}
      {percent !== null && (
        <Dialog kind="working" title={w.moving} extra={<DialogProgress percent={percent} label={w.moving} />}
          // At 100% everything is copied and the old files are being deleted.
          actions={<button type="button" className="btn" disabled={stopping || percent === 100}
            onClick={() => { setStopping(true); stop.current?.abort(); }}><Icon name="stop" />{stopping ? "Stopping…" : "Stop"}</button>} />
      )}
    </SettingRow>
  );
}
